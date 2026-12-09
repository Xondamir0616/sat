"""Conservative adapter for labeled, text-layer exports; page boundaries are not item boundaries."""
import re

MARKER=re.compile(r'^\s*(?:(?:Question\s+(?:ID|Id)|ID)\s*[:#]?\s*([\w-]{2,80})|Question\s+(\d+)\s*[.:]?)\s*$',re.I|re.M)
FIELD=re.compile(r'^\s*(Assessment|Section|Test Section|Domain|Skill|Difficulty|Passage|Question stem|Question|Correct Answer(?:\(s\)|s)?|Accepted Responses|Answer|Rationale|Answer Explanation|Explanation)\s*:\s*(.*)$',re.I)
ANSWER=re.compile(r'^(?:correct answer|answer|accepted responses)\b',re.I)
def split_page(page):
    matches=list(MARKER.finditer(page))
    if not matches:return [(None,page)]
    blocks=[(None,page[:matches[0].start()])]
    for i,m in enumerate(matches):
        blocks.append(((m[1] or '',m[2] or ''),page[m.end():matches[i+1].start() if i+1<len(matches) else len(page)]))
    return blocks
def parse(raw,original,pages):
    fields={};lines=[];active=None;warnings=[]
    mapping={'test section':'section','question stem':'stem','question':'stem','answer explanation':'explanation','rationale':'explanation'}
    for line in raw.splitlines():
        m=FIELD.match(line)
        if m:
            name=m[1].lower()
            name='key' if ANSWER.match(name) and name not in ('answer explanation',) else mapping.get(name,name)
            if name in fields and name=='key' and fields[name].strip()!=m[2].strip():warnings.append('Multiple answer keys')
            fields[name]=m[2].strip();active=name
        elif active in ('stem','passage','explanation'):
            fields[active]+='\n'+line
        elif line.strip() or lines:
            lines.append(line)
    content='\n'.join(lines).strip()
    stem=fields.get('stem','')
    if stem:content=(content+'\n'+stem).strip()
    opts=list(re.finditer(r'^\s*([A-D])[.)]\s+([^\n]*(?:\n(?!\s*[A-D][.)]\s).*)*)',content,re.M))
    choices=[{'id':m[1],'text':m[2].strip()} for m in opts]
    prompt=content[:opts[0].start()].strip() if opts else content
    passage=fields.get('passage','').strip()
    if not passage and '\n\n' in prompt:
        passage,_,prompt=prompt.rpartition('\n\n')
    answer=fields.get('key','').strip()
    q={k:fields.get(k,'') for k in ('assessment','section','domain','skill','difficulty')}
    q.update(originalId=original,sourcePages=pages,stem=prompt.strip(),passage=passage.strip(),explanation={'en':fields.get('explanation','').strip()},type='mcq' if choices or answer in list('ABCD') else 'spr',assets=[])
    if q['type']=='mcq':q.update(options=choices,correctOptionId=answer)
    else:q['acceptedResponses']=[x.strip() for x in re.split(r'\s*(?:,|;|\bor\b)\s*',answer) if x.strip()]
    return q,warnings
