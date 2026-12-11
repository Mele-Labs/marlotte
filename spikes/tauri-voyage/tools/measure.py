#!/usr/bin/env python3
"""The framework test's numbers: each case runs five times from a cold launch and the median is reported.

    python3 tools/measure.py [--runs 5] [--out results.json] [case ...]

Every window opens behind the frontmost app and is killed after its run. A case reads, per run:
  start    launch to first painted frame (each app writes `painted <epoch ms>` to a mark file)
  rss      resident memory 3 s after first paint, the app plus, for Tauri, the WebKit processes it started
  foot     physical footprint (Activity Monitor's Memory) of the same processes
  idle     CPU seconds those processes use over the next 10 s, as % of one core
  frames   for --measure cases, the page's own rAF frame times (Tauri only)
  rss_after  for the scroll case, memory after 4 s of scrolling the 2,000-row feed
"""
import json, os, re, signal, statistics, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
TAURI = os.path.join(HERE, '..', 'target', 'release', 'tauri-voyage')
GPUI = '/tmp/framework-test/bin/design-lab-measured'
GPUI_CWD = '/tmp/marlotte-gpui-test'
MARKS = '/tmp/framework-test/marks'

CASES = {
    'tauri-voyage': (TAURI, ['--place', 'above-deck', '--measure', 'idle']),
    'tauri-lab': (TAURI, ['--place', 'design-lab', '--measure', 'idle']),
    'tauri-scroll': (TAURI, ['--stress', '--measure', 'scroll']),
    'tauri-waterline': (TAURI, ['--measure', 'waterline']),
    'gpui-voyage': (GPUI, ['--app', '--crew', 'expedition']),
    'gpui-lab': (GPUI, ['--app', '--crew', 'expedition', '--place', 'design-lab']),
}


def now_ms():
    return time.time() * 1000


def procs():
    """pid -> (ppid, rss KB, cpu seconds, command) for every process."""
    out = subprocess.run(['ps', '-axo', 'pid=,ppid=,rss=,time=,comm='], capture_output=True, text=True).stdout
    table = {}
    for line in out.splitlines():
        parts = line.split(None, 4)
        if len(parts) < 5:
            continue
        pid, ppid, rss, cpu, comm = parts
        table[int(pid)] = (int(ppid), int(rss), cpu_seconds(cpu), comm)
    return table


def cpu_seconds(text):
    # [[dd-]hh:]mm:ss.cc
    days, _, rest = text.rpartition('-')
    bits = [float(b) for b in rest.split(':')]
    while len(bits) < 3:
        bits.insert(0, 0.0)
    return (int(days) if days else 0) * 86400 + bits[0] * 3600 + bits[1] * 60 + bits[2]


def webkit_pids(table):
    return {pid for pid, (_, _, _, comm) in table.items() if 'com.apple.WebKit' in comm}


def family(root, table, helpers):
    """The app, its children, and the WebKit helpers that appeared after it launched."""
    pids = {root}
    grew = True
    while grew:
        grew = False
        for pid, (ppid, *_rest) in table.items():
            if ppid in pids and pid not in pids:
                pids.add(pid)
                grew = True
    return (pids | helpers) & set(table)


def footprint_mb(pids):
    total = 0.0
    for pid in pids:
        out = subprocess.run(['footprint', '-p', str(pid)], capture_output=True, text=True).stdout
        m = re.search(r'Footprint:\s+([\d.]+)\s+(KB|MB|GB)', out)
        if m:
            total += float(m.group(1)) * {'KB': 1 / 1024, 'MB': 1, 'GB': 1024}[m.group(2)]
    return round(total, 1)


def wait_for(path, pattern, deadline):
    while time.time() < deadline:
        if os.path.exists(path):
            text = open(path).read()
            m = re.search(pattern, text, re.M)
            if m:
                return m
        time.sleep(0.02)
    return None


def run(case, index):
    exe, args = CASES[case]
    mark = os.path.join(MARKS, f'{case}.{index}.{int(time.time())}.txt')
    before = webkit_pids(procs())
    env = dict(os.environ)
    if exe == GPUI:
        env['MARLOTTE_PAINT_MARK'] = mark
        cmd, cwd = [exe] + args, GPUI_CWD
    else:
        cmd, cwd = [exe] + args + ['--mark', mark], '/tmp'
    t0 = now_ms()
    p = subprocess.Popen(cmd, cwd=cwd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    result = {}
    try:
        m = wait_for(mark, r'^painted (\d+)', time.time() + 20)
        if not m:
            return {'error': 'no paint'}
        result['start'] = round(int(m.group(1)) - t0, 1)
        time.sleep(3)
        table = procs()
        helpers = webkit_pids(table) - before
        pids = family(p.pid, table, helpers)
        result['procs'] = len(pids)
        result['rss'] = round(sum(table[x][1] for x in pids) / 1024, 1)
        result['foot'] = footprint_mb(pids)
        if case in ('tauri-voyage', 'tauri-lab', 'gpui-voyage', 'gpui-lab'):
            cpu0 = sum(table[x][2] for x in pids)
            time.sleep(10)
            table = procs()
            pids = family(p.pid, table, helpers)
            result['idle'] = round((sum(table[x][2] for x in pids) - cpu0) / 10 * 100, 2)
        else:
            m = wait_for(mark, r'^frames \w+ (\{.*?\})', time.time() + 30)
            result['frames'] = json.loads(m.group(1)) if m else None
            if case == 'tauri-scroll':
                table = procs()
                pids = family(p.pid, table, helpers)
                result['rss_after'] = round(sum(table[x][1] for x in pids) / 1024, 1)
                result['foot_after'] = footprint_mb(pids)
    finally:
        p.send_signal(signal.SIGTERM)
        try:
            p.wait(5)
        except subprocess.TimeoutExpired:
            p.kill()
        time.sleep(1.5)
    return result


def median(runs, key, sub=None):
    vals = [r[key][sub] if sub else r[key] for r in runs if r.get(key) is not None and 'error' not in r]
    return round(statistics.median(vals), 2) if vals else None


def main():
    argv = sys.argv[1:]
    runs, out = 5, '/tmp/framework-test/results.json'
    if '--runs' in argv:
        runs = int(argv[argv.index('--runs') + 1]); del argv[argv.index('--runs'):argv.index('--runs') + 2]
    if '--out' in argv:
        out = argv[argv.index('--out') + 1]; del argv[argv.index('--out'):argv.index('--out') + 2]
    cases = argv or list(CASES)
    os.makedirs(MARKS, exist_ok=True)
    results = json.load(open(out)) if os.path.exists(out) else {}
    for case in cases:
        run(case, 'warm')  # one discarded launch, so every counted run finds the binary in the page cache
        rs = [run(case, i) for i in range(runs)]
        summary = {k: median(rs, k) for k in ('start', 'rss', 'foot', 'idle', 'rss_after', 'foot_after', 'procs')}
        if any(r.get('frames') for r in rs):
            summary['frames'] = {k: median(rs, 'frames', k) for k in ('median', 'p95', 'max', 'over20', 'n')}
        results[case] = {'median': summary, 'runs': rs}
        print(case, json.dumps(summary), flush=True)
        json.dump(results, open(out, 'w'), indent=1)


if __name__ == '__main__':
    main()
