#!/usr/bin/env python3
"""CII v0.3 deterministic build and structural audit, Python 3.9+ stdlib only.
Canonical data is data/<table>.json. Never edit generated CSV/graph/index files.
"""
import argparse, csv, io, json, re, sys, math, datetime, collections, zipfile, hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parent; D=ROOT/'data'
TABLES=('organizations','people','technologies','information_products','roles','sources','relations','timeline','claims','patents','bibliography','research_topics','plants','product_routes','case_studies','historical_metrics','transactions','research_queue','revision_log','entity_aliases','identity_periods','technology_families')
AS_OF='2026-12-11'
def j(x): return json.dumps(x,ensure_ascii=False,indent=2)+'\n'
def split(x): return [s.strip() for s in (x or '').split(';') if s.strip()]
def load(): return {t:json.loads((D/(t+'.json')).read_text(encoding='utf-8')) for t in TABLES}
def idset(tables,t): return {r['id'] for r in tables[t]}
def isdate(s):
    if not re.fullmatch(r'\d{4}(?:-\d{2}(?:-\d{2})?)?',s): return False
    try: datetime.date.fromisoformat(s+('-01-01' if len(s)==4 else '-01' if len(s)==7 else ''));return True
    except ValueError: return False

def validate(T):
    errors=[];warnings=[];checks=[]; allids=set(); byid={};
    for t,rows in T.items():
        for r in rows:
            i=r.get('id','')
            if not isinstance(i,str) or not i or not re.fullmatch(r'[A-Za-z0-9_.-]+',i):errors.append(f'invalid ID {t}: {i}')
            if i in allids:errors.append(f'duplicate global ID: {i}')
            allids.add(i);byid[i]=r
    org=idset(T,'organizations');ppl=idset(T,'people');tech=idset(T,'technologies');node=org|ppl|tech|idset(T,'information_products');src=idset(T,'sources');tx=idset(T,'transactions');role=idset(T,'roles')
    fk={'source_ids':src,'source_id':src,'current_status_source_ids':src,'role_ids':role,'org_ids':org,'candidate_org_ids':org,'entity_ids':node,'subject_id':node,'object_id':node,'entity_id':allids,'technology_id':tech,'process_id':tech,'owner_id':org,'licensor_id':org,'epc_id':org,'process_designer_id':org,'buyer_ids':org,'seller_ids':org,'target_ids':allids,'transaction_id':tx,'co_licensor_ids':org,'inventor_ids':ppl,'original_assignee_ids':org,'parent_technology_id':tech,'child_technology_id':tech}
    for t,rows in T.items():
        for r in rows:
            i=r['id'];
            for k,allowed in fk.items():
                if k not in r:continue
                ref=split(r[k]);bad=set(ref)-allowed
                if bad:errors.append(f'{t}/{i}: {k} unresolved {sorted(bad)}')
                if len(ref)!=len(set(ref)):warnings.append(f'{t}/{i}: {k} repeated reference')
            if r.get('verification') in ('sourced_anchor','bibliographic_anchor','metadata_anchor') and t not in ('claims',) and not split(r.get('source_ids')):errors.append(f'{t}/{i}: anchored without source')
            if r.get('date_precision') in ('day','month','year'):
                date=r.get('event_date_or_period',r.get('date_or_period',r.get('closed_date','')));length={'day':10,'month':7,'year':4}[r['date_precision']]
                if date and (len(date)!=length or not isdate(date)):errors.append(f'{t}/{i}: {r["date_precision"]} incompatible with {date}')
            if r.get('valid_from') and r.get('valid_to') and isdate(r['valid_from']) and isdate(r['valid_to']) and r['valid_from']>r['valid_to']:errors.append(f'{t}/{i}: reversed interval')
            for k in ('capacity','price_amount','stake_percent','value'):
                if k not in r or not r[k] or (k=='value' and t!='historical_metrics'):continue
                try:
                    v=float(str(r[k]).replace(',',''))
                    if not math.isfinite(v) or v<0 or (k=='stake_percent' and v>100):raise ValueError()
                except ValueError:warnings.append(f'{t}/{i}: nonnumeric or contextual {k}={r[k]}')
            if r.get('capacity') and not r.get('capacity_unit'):errors.append(f'{t}/{i}: capacity missing unit')
            if r.get('price_amount') and not r.get('currency'):errors.append(f'{t}/{i}: price missing currency')
    for c in T['claims']:
        if not c.get('source_locator'):warnings.append(f'claims/{c["id"]}: no specific locator')
        if c.get('assertion_scope')=='field_anchor' and c['entity_id'] in byid:
            r=byid[c['entity_id']]; f=c['field']
            if f in r and str(r[f])!=str(c['value']):errors.append(f'claims/{c["id"]}: active field mismatches {c["entity_id"]}/{f}')
    for t in ['organizations','people','technologies','information_products']:
        for r in T[t]:
            if not r.get('name_en') or not r.get('name_zh'):errors.append(f'{t}/{r["id"]}: missing label')
    for r in T['sources']:
        if r.get('url') and not r['url'].startswith(('https://','http://')):warnings.append(f'sources/{r["id"]}: local/nonweb locator (do not link externally)')
    relkeys=collections.Counter((r['subject_id'],r['relation_type'],r['object_id'],r['event_date_or_period']) for r in T['relations'])
    for k,c in relkeys.items():
        if c>1:warnings.append(f'relations: {c} records same endpoint/predicate/date {k}; review contextual scope')
    # Immutable original archive: ensure all v0.2 IDs survive, not just graph nodes.
    arc=ROOT/'archive/baseline_v0.2.zip'; base={}; baseline_sha=''
    if arc.exists():
        baseline_sha=hashlib.sha256(arc.read_bytes()).hexdigest()
        with zipfile.ZipFile(arc) as z:
            if z.testzip():errors.append('baseline ZIP CRC failure')
            for n in z.namelist():
                t=Path(n).stem
                if '/data/' in n and n.endswith('.json') and t in T:
                    old=json.loads(z.read(n));base[t]=len(old);missing={r['id'] for r in old}-idset(T,t)
                    if missing:errors.append(f'{t}: removed baseline IDs {sorted(missing)}')
    else:warnings.append('baseline archive not present (acceptable for stripped deployment, not release ZIP)')
    return {'errors':errors,'warnings':warnings,'baseline_counts':base,'baseline_sha256':baseline_sha,'total_record_ids':len(allids),'table_counts':{t:len(v) for t,v in T.items()},'status_counts':{t:dict(collections.Counter(r.get('verification','not_applicable') for r in rows)) for t,rows in T.items()},'scope':'Structural and referential checks; no assertion of full factual verification.'}

def derived(T):
    out={}; evidence=collections.defaultdict(list)
    for r in T['claims']:evidence[r['entity_id']].append({k:r[k] for k in ('id','field','value','source_id','source_locator','verification','assertion_scope','evidence_origin','review_note') if k in r})
    def ev(i):return evidence[i]
    for t,rows in T.items():
        fields=list(dict.fromkeys(k for r in rows for k in r));buf=io.StringIO(newline='');w=csv.DictWriter(buf,fieldnames=fields,lineterminator='\r\n');w.writeheader();w.writerows(rows);out[D/(t+'.csv')]=b'\xef\xbb\xbf'+buf.getvalue().encode()
    nodes=[]; extended=[]; records={}; kinds={'organizations':'organization','people':'person','technologies':'technology','information_products':'information_product','plants':'plant','patents':'patent','bibliography':'bibliography','case_studies':'case_study','transactions':'transaction','product_routes':'product_route','research_queue':'research_task','sources':'source'}
    for t in TABLES:
        for r in T[t]:
            i=r['id']; records[i]={'table':t,'record':r,'claim_ids':[e['id'] for e in ev(i)]}
            if t not in kinds:continue
            label=r.get('name_en') or r.get('title') or r.get('name') or r.get('publication_number') or r.get('event_type') or i
            n=dict(id=i,label=label,label_zh=r.get('name_zh') or label,type=kinds[t],verification=r.get('verification','not_applicable'),source_ids=split(r.get('source_ids')),claim_ids=[x['id'] for x in ev(i)],record_origin=r.get('record_origin','v0.2'))
            if t=='organizations':n.update(role_ids=split(r['role_ids']),identity_scope=r.get('identity_scope',''),country_or_origin=r.get('country_or_origin',''),current_status_as_of=r.get('current_status_as_of',''))
            extended.append(n)
            if t in ('organizations','people','technologies','information_products'):nodes.append(n)
    edges=[];candidates=[]
    for r in T['relations']:
        e=dict(id=r['id'],source=r['subject_id'],target=r['object_id'],type=r['relation_type'],date=r['event_date_or_period'],source_ids=split(r['source_ids']),note=r['note'],verification=r['verification'],valid_from=r.get('valid_from',''),valid_to=r.get('valid_to',''),date_precision=r.get('date_precision',''),date_basis=r.get('date_basis',''),event_semantics=r.get('event_semantics',''),reference_event_date=r.get('reference_event_date',''),transaction_id=r.get('transaction_id',''),identity_note=r.get('identity_note',''),claim_ids=[x['id'] for x in ev(r['id'])],evidence=ev(r['id']),edge_kind='historical_claim')
        (edges if r['verification']=='sourced_anchor' else candidates).append(e)
    xe=list(edges);xn={n['id'] for n in extended}
    # These are record-navigation links only, not independent historical relationship assertions.
    for t,fields in {'plants':['owner_id','process_id','licensor_id','epc_id','process_designer_id','co_licensor_ids'],'patents':['technology_id','inventor_ids','original_assignee_ids'],'case_studies':['entity_ids'],'transactions':['buyer_ids','seller_ids','target_ids'],'product_routes':['technology_id']}.items():
        for r in T[t]:
            for f in fields:
                for dst in split(r.get(f)):
                    if dst in xn:xe.append(dict(id=f'nav:{r["id"]}:{f}:{dst}',source=r['id'],target=dst,type=f,edge_kind='record_navigation',verification=r.get('verification','not_applicable'),source_ids=split(r.get('source_ids')),note='Derived record link; not a separate verified legal or causal assertion.'))
    for r in T['technology_families']:
        if r['verification']=='sourced_anchor':xe.append(dict(id=r['id'],source=r['parent_technology_id'],target=r['child_technology_id'],type=r['relationship'],edge_kind='taxonomy',verification=r['verification'],source_ids=split(r['source_ids']),note=r['note']))
    base={'schema_version':'0.3','as_of':AS_OF,'note':'Historical anchors only; blank end date is unknown. Candidate edges are not in the default graph.'}
    out[D/'graph.json']=j(dict(base,nodes=nodes,edges=edges,candidate_edges=candidates)).encode();out[D/'graph_extended.json']=j(dict(base,nodes=extended,edges=xe,candidate_edges=candidates)).encode()
    out[D/'records_index.json']=j(records).encode()
    counts={t:len(rows) for t,rows in T.items()}
    for t in ('organizations','people','technologies'):counts[t+'_sourced']=sum(r['verification']=='sourced_anchor' for r in T[t])
    counts.update(bibliography_sourced=sum(r['verification']=='bibliographic_anchor' for r in T['bibliography']),sources_retrieved=sum(r['status']=='retrieved' for r in T['sources']),sources_local_book=sum(r['status']=='local_full_text_available' for r in T['sources']),sources_v03_checked=sum(bool(r.get('v03_checked_on')) for r in T['sources']),sources_v03_new=sum(r.get('review_origin')=='v0.3_external' for r in T['sources']),graph_nodes=len(nodes),graph_edges=len(edges),graph_candidate_edges=len(candidates),extended_graph_nodes=len(extended),extended_graph_edges=len(xe),schema_version='0.3',as_of=AS_OF)
    out[D/'manifest.json']=j(counts).encode()
    # Human-readable lists from same canonical data, Markdown escaped.
    def esc(s):return str(s or '').replace('|','\\|').replace('\n',' ')
    for t,cols in [('organizations',['id','name_en','name_zh','country_or_origin','role_ids','historical_anchor','technology_focus','verification','source_ids']),('people',['id','name_en','name_zh','type','org_ids','research_anchor','verification','source_ids']),('technologies',['id','name_en','name_zh','sector','historical_time_note','research_anchor','verification','source_ids']),('bibliography',['id','title','author','year','isbn_or_identifier','verification','research_value','source_ids']),('plants',['id','name','site','process_id','start_up_date','capacity','capacity_unit','stage','source_ids','notes'])]:
        lines=[f'# {t} | CII v0.3', '', '由 canonical JSON 自动生成；来源 ID 查 sources。历史锚点不是全部事实核验，lead_only 仅作研究线索。', '', '| '+' | '.join(cols)+' |','| '+' | '.join(['---']*len(cols))+' |']
        for r in T[t]:lines.append('| '+' | '.join(esc(r.get(c,'')) for c in cols)+' |')
        out[ROOT/'docs'/(t+'_index.md')]= ('\n'.join(lines)+'\n').encode()
    return out,counts

def main():
    a=argparse.ArgumentParser();a.add_argument('--check',action='store_true',help='read-only deterministic comparison');a.add_argument('--report',action='store_true',help='write structural validation JSON');args=a.parse_args();T=load();report=validate(T)
    if report['errors']:
        print(j(report));return 1
    out,counts=derived(T);bad=[]
    for p,b in out.items():
        if args.check:
            if not p.exists() or p.read_bytes()!=b:bad.append(str(p.relative_to(ROOT)))
        else:p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
    report['generated_files']=len(out);report['generated_mismatches']=bad;report['manifest']=counts;report['result']='PASS' if not bad else 'FAIL'
    if args.report:(ROOT/'reports'/'validation.json').write_text(j(report),encoding='utf-8')
    print(j({'result':report['result'],'table_counts':report['table_counts'],'errors':report['errors'],'warnings':report['warnings'],'generated_mismatches':bad,'manifest':counts}));return bool(bad)
if __name__=='__main__':sys.exit(main())
