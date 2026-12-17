"""Offline D3 qualification. Run only inside scripts/heavy with an isolated target."""
from pathlib import Path
import json
import os
import shutil
import subprocess as sp
import sys
import tempfile
import time

assert __debug__ and os.environ['CARGO_NET_OFFLINE']=='true'
os.umask(0o077)
HOST=Path(__file__).resolve().parents[1]/'execution_host'
EXE=Path(os.environ['CARGO_TARGET_DIR'])/'debug/examples/workspace_interaction'
FIRST='Change the greeting to Hello, crew!'
FOLLOW='Make it Hello, Marlotte crew!'
FAIL='Exercise the failing greeting regression'
env=dict(PATH='/opt/homebrew/bin:/usr/bin:/bin',GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL='/dev/null',
         GIT_TERMINAL_PROMPT='0',GIT_AUTHOR_NAME='D3',GIT_COMMITTER_NAME='D3',
         GIT_AUTHOR_EMAIL='test@example.invalid',GIT_COMMITTER_EMAIL='test@example.invalid')


def git(folder,*args):
    return sp.check_output(['/usr/bin/git',*args],cwd=folder,env=env,text=True,timeout=10).strip()


def allocate(root, ship='demo', history=None):
    allocation=root/'allocation'
    allocation.mkdir()
    (root/'state').mkdir()
    repo=root/'fixture'
    shutil.copytree(HOST/'development_fixture',repo,ignore=shutil.ignore_patterns('CLAUDE.md'))
    git(repo,'init','-q','-b','candidate')
    git(repo,'add','.')
    git(repo,'commit','-qm','Fixture')
    base=git(repo,'rev-parse','HEAD')
    info=dict(ship=ship,assignment=history or root.name,repository='greeting',environment='local',baseline=base)
    def prepare(**patch):
        request=dict(info,id='prepare',kind='prepare',source=str(repo))
        request.update(patch)
        return json.loads(sp.check_output([sys.executable,'-I','-B',HOST/'development.py',allocation],
                           input=json.dumps(request)+'\n',text=True,env=env,timeout=30))
    if root.name=='stale':
        result=prepare(baseline='0'*40)
        assert result['outcome']!='passed'
        print('PASS incorrect starting revision held')
        return
    r=prepare()
    assert r['outcome']=='passed',r
    assert git(repo,'rev-parse','HEAD^{tree}')==r['tree']
    st=allocation.stat()
    return dict(info,tree=r['tree'],checkpoint=r['checkpoint'],root_id=f'{st.st_dev}-{st.st_ino}')


class Desktop:
    def __init__(self,root,a,fresh=False,state='state'):
        self.n=0
        self.p=sp.Popen([EXE],cwd=root/state,env=dict(env,D22_HISTORY=a['assignment'],
              D22_NEW=str(int(fresh)),D3_ALLOCATION=json.dumps(a),TMPDIR=str(root)),
              stdin=sp.PIPE,stdout=sp.PIPE,text=True)
    def send(self,op,**value):
        self.n+=1
        self.p.stdin.write(json.dumps([self.n,op,value])+'\n')
        self.p.stdin.flush()
    def read(self):
        line=self.p.stdout.readline()
        assert line,('unexpected EOF',self.p.poll())
        n,phase,result=json.loads(line)
        assert phase=='done'
        return n,result
    def call(self,op,**value):
        self.send(op,**value)
        while True:
            n,v=self.read()
            if n==self.n:
                return v
            assert n==0
    def finish(self,expected):
        while True:
            _,v=self.read()
            if v['state'] not in ('investigating','verifying','changed'):
                assert v['state']==expected,v
                return v
    def close(self):
        self.p.stdin.close()
        self.p.stdout.read()
        assert self.p.wait(timeout=10)==0


def exercise(root,scenario):
    root.mkdir()
    a=allocate(root)
    if not a:
        return
    work=root/'allocation'/'work'
    source=work/'src/main.rs'
    d=Desktop(root,a,True)
    assert d.call('observe')['state']=='idle'
    assert d.call('publish') is None
    assert d.call('submit',intent='bad',body='Publish this change') is None
    assert d.call('submit',intent='wrong',body=FIRST,path='/tmp') is None
    assert d.call('submit',intent='skip',body=FOLLOW) is None
    if scenario=='negative':
        d.close()
        for k in ['repository','ship','baseline','environment','root_id']:
            bad=Desktop(root,{**a,k:'wrong'})
            assert bad.p.wait(timeout=4)!=0
        import runpy
        host=runpy.run_path(str(HOST/'development.py'))
        handle=host['handle']
        handle.__globals__['LIMIT']=1
        request={k:a[k] for k in host['KEYS']}
        allocation=root/'allocation'
        before=(allocation/'state.json').read_bytes()
        try:
            handle(allocation,dict(request,id='capacity',kind='inspect',tree=a['tree']))
        except host['Hold'] as exc:
            assert str(exc)=='capacity',exc
        else:
            raise AssertionError('did not block over quota')
        assert before==(allocation/'state.json').read_bytes()
        print('PASS injected quota exhaustion held before host reservation')
        source.write_text(source.read_text().replace('Hello','external'))
        d=Desktop(root,a)
        assert d.call('submit',intent='stale',body=FIRST) is None
        d.close()
        work.rename(root/'absent')
        d=Desktop(root,a)
        assert d.call('observe')['state']=='blocked'
        assert d.call('submit',intent='missing',body=FIRST) is None
        d.close()
        print('PASS changed source, wrong enrollment, missing work, forbidden operations')
        return
    if scenario=='detached':
        d.send('submit',intent='lost',body=FIRST)
        d.close()  # owner detaches without installing any response
        d=Desktop(root,a)
        v=d.call('observe')
        assert v['state']=='review' and v['usage']['attempts']==1,v
        assert d.call('submit',intent='lost',body=FIRST)==v
        assert d.call('submit',intent='lost',body=FOLLOW) is None
        d.close()
        print('PASS lost acknowledgment, read-only reconciliation and no duplicate execution')
        return
    v=d.call('submit',intent='one',body=FAIL if scenario=='failure' else FIRST)
    assert v['state']=='investigating' and v['usage']['attempts']==1,v
    if scenario=='interrupt':
        shutil.copytree(root/'state',root/'interrupted')
        assert d.call('interrupt',attempt='stale') is None
        s=d.call('interrupt',attempt=v['attempt'])
        assert s['state']=='interrupted' and not s['files'],s
        d.close()
        d=Desktop(root,a,state='interrupted')
        assert d.call('observe')['state']=='uncertain'
        assert d.call('submit',intent='two',body=FIRST) is None
        d.close()
        print('PASS confirmed Stop, stale attempt, active snapshot after custody loss held')
        return
    if scenario=='afteredit':
        while True:
            _,v=d.read()
            if v['state']=='changed':
                break
            assert v['state']=='investigating',v
        s=d.call('interrupt',attempt=v['attempt'])
        assert s['state']=='interrupted' and s['files']==['src/main.rs']
        assert s['verification']=='unknown' and s['preview'] is None
        d.close()
        assert 'Hello, crew!' in source.read_text()
        assert 'starts_with("Hello")' in source.read_text()
        print('PASS stopped between commands with unverified changes retained')
        return
    if scenario=='failure':
        s=d.finish('blocked')
        assert s['verification']=='failed' and 'Bad' in source.read_text()
        d.close()
        print('PASS actual regression failure with changes retained')
        return
    first=d.finish('review')
    assert 'Hello, crew!' in source.read_text()
    d.close()
    d=Desktop(root,a)
    assert d.call('observe')==first
    assert d.call('submit',intent='one',body=FIRST)==first
    assert d.call('submit',intent='desktop-107',body=FOLLOW)['attempt']!=first['attempt']
    s=d.finish('review')
    assert [(i["body"],i["intent"],i["revision"],i["state"]) for i in s["instructions"]]==[(FIRST,"one",1,"completed"),(FOLLOW,"desktop-107",107,"completed")]
    assert all(i["ship"]==a["ship"] and i["assignment"]==a["assignment"] for i in s["instructions"])
    assert s['objective']==FIRST and s['context']=='unavailable'
    assert s['usage']=={'attempts':2,'tokens':None}
    assert d.call('submit',intent='over-budget',body=FOLLOW) is None
    assert [e['position'] for e in s['events']]==list(range(1,len(s['events'])+1))
    assert s['verification']=='passed' and s['tree']!=first['tree']
    assert git(work,'rev-parse',s['checkpoint']+'^{tree}')==s['tree']
    assert git(work,'diff','--name-only',s['base'],s['checkpoint'])=='src/main.rs'
    assert 'Hello, Marlotte crew!' in source.read_text()
    assert git(root/'fixture','status','--porcelain')==''
    assert not git(work,'remote')
    assert s['preview']['tree']==s['tree'] and s['preview']['state']=='retained'
    d.close()
    d=Desktop(root,a)
    assert d.call("observe")["instructions"]==s["instructions"]
    d.close()
    data=json.loads((root/'allocation/state.json').read_text())
    assert len(data['results'])==15 and not data['pending']
    for k,r in data['results'].items():
        assert r['reclaimed'] and r['outcome']=='passed'
        if r['kind']=='preview' and r['tree']==s['tree']:
            preview=root/'allocation/previews'/(k+'.html')
            assert 'Hello, Marlotte crew!' in preview.read_text()
            print('preview',r['preview'],'allocated',r['usage']['allocated_bytes'])
    journal=root/'allocation/state.json'
    original=journal.read_bytes()
    data['previews'].pop(s['preview']['id'])
    journal.write_text(json.dumps(data))
    d=Desktop(root,a)
    assert d.call('observe')['state']=='blocked'
    d.close()
    journal.write_bytes(original)
    preview.rename(root/'missing.html')
    d=Desktop(root,a)
    held=d.call('observe')
    assert held['state']=='blocked' and held['preview'] is None and held['verification']=='unknown'
    d.close()
    print('PASS missing retained preview invalidates review')
    print('projection',json.dumps(s))
    print('patch\n'+git(work,'diff',s['base'],s['checkpoint']))
    print('PASS exact checkpoint, follow-up, two-attempt cap, offline checks, local preview and no remote')


if __name__=='__main__':
    start=time.monotonic()
    with tempfile.TemporaryDirectory(prefix='assignment-') as scratch:
        for name in ('success','negative','stale','interrupt','afteredit','failure','detached'):
            exercise(Path(scratch)/name,name)
    assert not Path(scratch).exists()
    print('PASS assignment teardown seconds',round(time.monotonic()-start,3))
