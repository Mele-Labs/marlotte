"""D3-A2. Offline transport only. Test supplies changes externally, never via Engine."""
import json
import runpy
import sys
import subprocess
import tempfile
import time
from pathlib import Path

a1 = runpy.run_path(str(Path(__file__).with_name("assignment_test.py")))
QUESTION = "Change the greeting in this application to 'Hello, crew!' and leave the application ready for verification."
a1["env"].update(GIT_AUTHOR_DATE="2026-12-15T00:00:00+0000",GIT_COMMITTER_DATE="2026-12-15T00:00:00+0000")
Desktop = a1["Desktop"]
git = a1["git"]


def exercise(root, case):
    root.mkdir()
    a = a1["allocate"](root)
    allocation = root/"allocation"
    work = allocation/"work"
    source = work/"src/main.rs"
    journal = allocation/"state.json"
    client = Desktop(root, a, True)
    assert client.call("observe")["instructions"] == []
    assert client.call("submit", intent="desktop-01", body=QUESTION) is None
    assert client.call("submit", intent="desktop-41", body=a1["FIRST"]) is None
    args = dict(intent="desktop-41", body=QUESTION)
    v = client.call("submit", **args)
    assert v["instructions"] == [dict(**args, state="accepted", revision=41, ship=a["ship"], assignment=a["assignment"])]
    assert client.call("interrupt", attempt="stale") is None
    assert v["usage"]["attempts"] == 1
    assert source.read_bytes() == (root/"fixture/src/main.rs").read_bytes()
    # External fixture driver, independent of both the protocol claim and host verification.
    if case != "no_change":
        text = source.read_text().replace('"Hello"', '"Bad"' if case=="tests" else '"Hello, crew!"', 1)
        if case == "compile":
            text = source.read_text().replace('"Hello"', '123', 1)
        if case=="wrong":
            text=text.replace("Hello, crew!","Hello, other!")
        if case == "partial":
            text = "fn greeting() {"
        source.write_text(text)
    if case=="ok":
        # Real local developer build. Its products must not enter the trusted target.
        work=source.parent.parent
        subprocess.run(["/opt/homebrew/bin/cargo","test","--frozen","-j2","--","--test-threads=1"],
            env=dict(a1["env"],HOME=str(root),CARGO_NET_OFFLINE="true"),cwd=work,check=True,timeout=60)
        assert (work/"target/debug").is_dir()
    if case=="stop":
        result = client.call("interrupt",attempt=v["attempt"])
        assert result["state"]=="interrupted" and "Hello, crew!" in source.read_text()
        assert result["patch"] and result["files"]==["src/main.rs"]
    elif case=="cancel":
        deadline=time.monotonic()+20
        while (json.loads(journal.read_text()).get("pending") or {}).get("kind")!="build":
            assert time.monotonic()<deadline
            time.sleep(.003)
        # Wait for an actual Cargo process-group leader, excluding version probes.
        while time.monotonic()<deadline:
            rows=subprocess.check_output(["/bin/ps","-axo","ppid=,pid=,pgid=,ucomm="],text=True)
            procs=[r.split(None,3) for r in rows.splitlines() if len(r.split(None,3))==4]
            parents={pid for parent,pid,_,_ in procs if parent==str(client.p.pid)}
            builds=[pid for parent,pid,group,exe in procs if parent in parents and group==pid and exe.strip()=="cargo"]
            if builds:
                break
        else:
            raise AssertionError("active build never observed")
        client.send("observe")
        client.send("interrupt", attempt=v["attempt"])
        while True:
            n, pending = client.read()
            if n:
                break
        assert n == client.n-1 and pending["state"]=="verifying"
        n, result = client.read()
        assert n == client.n
        host=runpy.run_path(str(a1["HOST"]/"development.py"))
        assert not host["group_alive"](int(builds[0]))
        receipt=next(r for r in json.loads(journal.read_text())["results"].values() if r["kind"]=="build")
        assert receipt["reclaimed"] and receipt["reason"]=="cancelled" and receipt["exit"]<0,receipt
        assert result["state"]=="interrupted" and result["verification"]=="unknown"
        print("active build", receipt["exit"], receipt["elapsed_ms"], "ms group absent")
    elif case=="lost":
        client.close()
        client=Desktop(root,a)
        result=client.call("observe")
        assert result["state"]=="review"
    else:
        result=client.finish({"ok":"review","no_change":"uncertain","wrong":"blocked","compile":"blocked","tests":"blocked","partial":"uncertain"}[case])
    client.close()
    data=json.loads(journal.read_text())
    assert not data["pending"] and all(r["reclaimed"] for r in data["results"].values())
    if case in ("ok","lost"):
        assert result["instructions"][0]["state"]=="completed"
        assert result["verification"]=="passed"
        assert result["files"]==["src/main.rs"]
        assert git(work,"diff","--name-only",a["baseline"],result["checkpoint"])=="src/main.rs"
        raw_patch = subprocess.check_output(
            ["/usr/bin/git", "diff", a["baseline"], result["checkpoint"]], cwd=work, env=a1["env"])
        assert raw_patch == result["patch"].encode()
        assert git(work,"rev-parse",result["checkpoint"]+"^{tree}")==result["tree"]
        preview=allocation/"previews"/(result["preview"]["id"]+".html")
        assert "Hello, crew!" in preview.read_text()
        print("review",json.dumps(result))
        if case=="ok":
            import hashlib
            preview_bytes=preview.read_bytes()
            assert hashlib.sha256(preview_bytes).hexdigest()==result["preview"]["sha256"]
            print("preview-bytes",preview_bytes.hex())
            print("allocated-bytes",max(r["usage"]["allocated_bytes"] for r in data["results"].values()))
    else:
        assert result["preview"] is None and result["state"]!="review"
        if case in ("compile","tests","wrong"):
            kind={"compile":"build","tests":"regression","wrong":"preview"}[case]
            assert any(r["kind"]==kind and r["outcome"]=="failed" for r in data["results"].values())
            assert result["verification"]=="failed" and result["patch"]
        if case=="partial":
            assert result["patch"] and source.read_text()=="fn greeting() {"
    client=Desktop(root,a)
    restored=client.call("observe")
    assert restored["instructions"]==result["instructions"]
    if case!="no_change" and case!="stop":
        assert client.call("submit",**args)==restored
    assert client.call("submit",intent="desktop-42",body=QUESTION) is None
    client.close()
    assert journal.read_text() and json.loads(journal.read_text())==data
    if case=="cancel":
        # External continuation uses a new local operation without reopening a turn.
        host=runpy.run_path(str(a1["HOST"]/"development.py"))
        fields={k:a[k] for k in host["KEYS"]}
        req=dict(fields,id="local-check",kind="build",tree=result["tree"],checkpoint=result["checkpoint"],native=True)
        # Request and Stop arrive together before the host reads either byte.
        early = subprocess.check_output(
            [sys.executable, "-I", "-B", a1["HOST"]/"development.py", allocation],
            input=json.dumps(dict(req, id="early-stop")).encode()+b"\n!", env=a1["env"], timeout=15)
        stopped = json.loads(early)
        assert stopped["outcome"] == "interrupted" and stopped["reason"] == "cancelled"
        assert stopped["started"] is False and stopped["exit"] is None and stopped["reclaimed"]
        print("PASS queued Stop before command launch")
        check=host["handle"](allocation,req)
        assert check["outcome"]=="passed" and check["reclaimed"]
    assert not git(root/"fixture","status","--porcelain") and not git(work,"remote")
    print("PASS native replay",case,result["state"],data["usage"] if "usage" in data else "closed",flush=True)


if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="native-") as scratch:
        for case in ("ok","stop","cancel","no_change","compile","tests","wrong","partial","lost"):
            exercise(Path(scratch)/case,case)
    assert not Path(scratch).exists()
    print("PASS native replay teardown")
