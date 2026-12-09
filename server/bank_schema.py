"""Question normalization for the local bulk library. Never infer a missing answer."""
import hashlib
import json
import re
import unicodedata
from pathlib import Path
from fractions import Fraction

ROOT=Path(__file__).resolve().parents[1]
TAXONOMY=json.loads((ROOT/'web/data/taxonomy.json').read_text())
SECTIONS=('Reading and Writing','Math')
def slug(text):
    return re.sub(r'[^a-z0-9]+','-',str(text).lower()).strip('-')
DOMAIN_IDS={slug(d):d for d in TAXONOMY}
SKILLS={slug(s):(d,s) for d,skills in TAXONOMY.items() for s in skills}
ALIASES={'command-of-evidence-textual':'command-of-evidence','command-of-evidence-quantitative':'command-of-evidence',
         'probability-and-conditional-probabilities':'probability-and-conditional-probability',
         'one-variable-data-distributions-and-measures-of-center-and-spread':'one-variable-data-distributions-and-measures-of-center-and-spread',
         'evaluating-statistical-claims-observational-studies-and-experiments':'evaluating-statistical-claims-observational-studies-and-experiments'}
def digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def normalize(text):
    # NFC preserves superscripts, unlike compatibility normalization.
    return ' '.join(unicodedata.normalize('NFC',text).split())
def text(value):
    return value.strip() if isinstance(value,str) else ''
def canonical(q,defaults):
    q=dict(q)
    for field in ('section','domain','skill','difficulty'):
        q[field]=text(q.get(field)) or text(defaults.get(field))
    if slug(q['section']) in ('reading-writing','reading-and-writing','rw','r-w'):
        q['section']=SECTIONS[0]
    if slug(q['section'])=='math':
        q['section']='Math'
    skill_id=ALIASES.get(slug(q['skill']),slug(q['skill']))
    d,skill=SKILLS.get(skill_id,('',q['skill']))
    q['skill']=skill
    domain_id=slug(q['domain']).replace('problem-solving-and-data-analysis','problem-solving-and-data-analysis')
    q['domain']=DOMAIN_IDS.get(domain_id,q['domain']) if q['domain'] else d
    if q['domain'] in TAXONOMY and not q['section']:
        q['section']=SECTIONS[int(list(TAXONOMY).index(q['domain'])>=4)]
    q['categoryIds']={'domain':slug(q['domain']),'skill':skill_id}
    q['difficulty']=q['difficulty'].lower()
    q['passage']=text(q.get('passage'));q['stem']=text(q.get('stem'))
    q['tags']=[]  # incoming collections are for learning
    q.setdefault('assets',[]);q.setdefault('hints',[]);q.setdefault('explanation',{})
    q['provenance']={'kind':'local import','author':defaults.get('name','Personal collection'),'license':'Private study','reviewStatus':'draft'}
    raw_id=text(q.get('originalId') or q.get('id'))
    if raw_id:q['originalId']=raw_id
    return q
def validate(q):
    issues=[]
    section=q['section'];domain=q['domain']
    if domain not in TAXONOMY or q['skill'] not in TAXONOMY.get(domain,[]) or section!=SECTIONS[int(domain in list(TAXONOMY)[4:])]:
        issues.append('Unknown or inconsistent section, domain or skill')
    if q['difficulty'] not in ('easy','medium','hard'):issues.append('Unknown difficulty')
    if not q['stem']:issues.append('Missing question')
    if not isinstance(q['explanation'],dict) or any(not isinstance(v,str) for v in q['explanation'].values()):issues.append('Invalid explanation')
    if not isinstance(q['hints'],list) or not all(isinstance(h,str) for h in q['hints']):issues.append('Invalid hints')
    if not isinstance(q['assets'],list) or any(not isinstance(a,dict) or not re.fullmatch('[a-f0-9]{64}',str(a.get('image',''))) or not text(a.get('alt')) for a in q['assets']):issues.append('Unsupported asset')
    if q.get('type')=='mcq':
        opts=q.get('options')
        if not isinstance(opts,list) or len(opts)!=4 or any(not isinstance(o,dict) or o.get('id')!=k or not text(o.get('text')) for o,k in zip(opts or [],'ABCD')):
            issues.append('Expected four distinct labeled choices')
        elif len({normalize(o['text']) for o in opts})!=4:issues.append('Repeated choices')
        if q.get('correctOptionId') not in list('ABCD'):issues.append('Missing or invalid answer key')
    elif q.get('type')=='spr' and section=='Math':
        vals=q.get('acceptedResponses')
        if not isinstance(vals,list) or not vals or not all(isinstance(v,str) and len(v)<=24 and re.fullmatch(r'-?(?:\d+/[1-9]\d*|\d+(?:\.\d*)?|\.\d+)',v) for v in vals):
            issues.append('Missing or invalid numeric responses')
    else:issues.append('Unsupported question type')
    return issues
def identities(q):
    opts=q.get('options') or []
    body=digest([normalize(q['passage']),normalize(q['stem']),[normalize(text(o.get('text'))) for o in opts if isinstance(o,dict)],q['assets']])
    original=q.get('originalId')
    identity='bulk-'+(digest(original.lower()) if original else body)
    answers=q.get('acceptedResponses') or []
    if q.get('type')=='spr':
        try:answers=sorted({str(Fraction(v)) for v in answers})
        except (ValueError,TypeError,ZeroDivisionError):pass
    key=digest(q.get('correctOptionId') or answers)
    fingerprint=digest([body,key,q['domain'],q['skill'],q['difficulty'],q.get('explanation'),q.get('hints'),q.get('distractorExplanations')])
    return identity,body,key,fingerprint
