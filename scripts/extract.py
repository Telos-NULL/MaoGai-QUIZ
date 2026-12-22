import zipfile,xml.etree.ElementTree as E,re,collections,sys,json
from pathlib import Path
sys.stdout.reconfigure(encoding='utf8')
r=E.fromstring(zipfile.ZipFile(sys.argv[1]).read('word/document.xml'))
p=[''.join(t.text or '' for t in a.findall('.//{*}t')).strip() for a in r.findall('.//{*}p')]
p=list(filter(bool,p))
start=p.index('导论：题目与答案')
keys=[re.sub(r'^\d+\s+|\s','',x) for x in p[:start] if re.match(r'^\d+\s',x)]
qs=[]
for i,s in enumerate(p[start:],start):
    m=re.match(r'(\d+)\.\s*【(.+?)】(.*)',s)
    if not m: continue
    n,k,t=m.groups()
    opts={}
    j=i+1
    while not p[j].startswith('正确答案'):
        x=p[j]
        if re.match('[A-D]、',x): opts[x[0]]=x[2:].strip()
        elif opts: assert re.fullmatch('[BCD]+',x) and x==keys[len(qs)][1:]
        else: t+=x
        j+=1
    a=p[j].split('：')[-1].strip().replace('对','A').replace('错','B')
    if k=='判断题': opts={'A':'正确','B':'错误'}
    qs.append(dict(n=int(n),k=k[0:2],t=t.strip(),o=opts,a=a))
assert [i for i,q in enumerate(qs) if q['n']==1]==[0,59,219,374,474,570,680,788,883]
assert len(qs)==len(keys)==960
assert collections.Counter(q['k'] for q in qs)=={'判断':501,'单选':265,'多选':194}
c=-1
for i,q in enumerate(qs):
    if q['n']==1: c+=1; offset=i
    assert q['n']==i-offset+1 and q['t'] and q['a']==keys[i]
    assert ''.join(q['o'])==('AB' if q['k']=='判断' else 'ABCD')
    assert all(q['o'].values()) and set(q['a'])<=q['o'].keys()
    q.update(c=c,id=f"{c}-{q['n']}")
assert c==8
Path('src/questions.json').write_text(json.dumps(qs,ensure_ascii=False,indent=1),encoding='utf8')

print('已校验 9 个章节、960 道题及全部参考答案')
