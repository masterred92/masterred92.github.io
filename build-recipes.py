"""Run with the DEB checkout directory as argument. Refresh source notes when updating."""
from pathlib import Path
import sys,re,json,collections
src=Path(sys.argv[1])
data=(src/'Data.lua').read_text()
def block(key):return data.split('  '+key+' = {',1)[1].split('  },',1)[0]
def nums(s):return {int(k):int(v) for k,v in re.findall(r'\[(\d+)\] = (\d+)',s)}
names={int(k):json.loads(v) for k,v in re.findall(r'\[(\d+)\] = (".*"),',block('names'))}
vendor=nums(block('buy'))
base=nums((src/'BaselinePrices.lua').read_text())
hidden=set(map(int,re.findall(r'\[(\d+)\]',block('hidden'))))
profs=re.findall('"([^"]+)"',block('professions').split('}')[0])
req={int(sp):int(rank) for sp,rank in re.findall(r'"(\d+);(\d+)"',block('teach'))}
items={}; rows=collections.defaultdict(list)
for line in re.findall('"([^"]+)"',block('recipes')):
    i,lo,hi,p,y,g,spell,m=line.split(';')
    i,p,y,g,spell=map(int,[i,p,y,g,spell])
    mats=[list(map(int,pair.split(':'))) for pair in m.split(',') if pair]
    if i in hidden or not i in names or not mats or g<=0 or g<y or any(j in hidden or j not in names or n<1 for j,n in mats):continue
    for j,n in mats:items[j]=[names[j],vendor.get(j),base.get(j)]
    rows[profs[p-1]].append([names[i],spell,y,g,req.get(spell),mats])
for prof in rows:rows[prof].sort()
print(len(items),{p:len(rr) for p,rr in rows.items()})
dest=Path('professions')
for k,d in [('materials',items),('recipes',rows)]:
    (dest/(k+'.json')).write_text(json.dumps(d,ensure_ascii=False,separators=(',',':')).replace('],["','],\n["')+'\n')
