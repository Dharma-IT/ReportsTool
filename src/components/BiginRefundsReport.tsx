import { useMemo, useState } from 'react'
import CsvExportButton from './CsvExportButton'
import type { BiginTransaction } from '../../api/_lib/bigin-transactions'
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const columns: {key: keyof BiginTransaction; label: string}[] = [{key:'paidDate',label:'Paid date'},{key:'owner',label:'Deal owner'},{key:'dealName',label:'Deal name'},{key:'amount',label:'Recorded amount'},{key:'contact',label:'Contact name'},{key:'phone',label:'Phone number'},{key:'pipeline',label:'Pipeline'}]
export default function BiginRefundsReport({rows,range,reportLoading}:{rows:BiginTransaction[];range:{from:string;to:string}|null;reportLoading:boolean}) {
  const [page,setPage]=useState(1)
  const [sort,setSort]=useState<{key:keyof BiginTransaction;direction:number}>({key:'paidDate',direction:-1})
  const sorted=useMemo(()=>[...rows].sort((a,b)=>{
    const left=a[sort.key]??'',right=b[sort.key]??''
    return (typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right)))*sort.direction||a.id.localeCompare(b.id)
  }),[rows,sort])
  const pages=Math.max(1,Math.ceil(rows.length/50))
  return <section className="bigin-table-card bigin-refunds-card" aria-labelledby="bigin-refunds-title">
    <div className="bigin-table-heading"><div><h2 id="bigin-refunds-title">Refunds</h2><p className="bigin-items-description">Refund stage / both pipelines / selected Paid Date range.</p></div><div className="bigin-table-actions"><span>{range&&!reportLoading?`${rows.length} refunded deals / USD`:'USD'}</span><CsvExportButton label="Export refunds CSV" filename={`bigin-refunds-${range?.from}-${range?.to}.csv`} columns={columns} rows={sorted} disabled={reportLoading||!range} /></div></div>
    {reportLoading?<p role="status" className="bigin-empty">Loading refunded deals...</p>:!range?<p className="bigin-empty">Apply your paid date range to view refunds.</p>:!rows.length?<p className="bigin-empty">No deals in the Refund stage have a Paid Date in this range.</p>:<>
      <div className="bigin-table-scroll"><table><thead><tr>{columns.map(column=><th key={column.key} aria-sort={sort.key===column.key?sort.direction===1?'ascending':'descending':'none'}><button onClick={()=>{setSort({key:column.key,direction:sort.key===column.key?-sort.direction:1});setPage(1)}}>{column.label}<svg className="bigin-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d={sort.key===column.key?sort.direction===1?'M12 20V4m-6 6 6-6 6 6':'M12 4v16m-6-6 6 6 6-6':'M8 3v14m-4-4 4 4 4-4M16 21V7m-4 4 4-4 4 4'}/></svg></button></th>)}</tr></thead><tbody>{sorted.slice((page-1)*50,page*50).map(row=><tr key={row.id}>{columns.map(column=><td key={column.key}>{column.key==='amount'?money.format(row.amount):column.key==='dealName'?<a className="bigin-deal-link" href={`https://bigin.zoho.com/bigin/org945767910/Home#/deals/${encodeURIComponent(row.id)}?section=notes`} target="_blank" rel="noopener noreferrer">{row.dealName}<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M14 3h7v7m0-7L10 14M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"/></svg></a>:row[column.key]||'Not provided'}</td>)}</tr>)}</tbody></table></div>
      <footer className="bigin-pagination"><span>{(page-1)*50+1} to {Math.min(page*50,rows.length)} of {rows.length}</span><div><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page===pages} onClick={()=>setPage(p=>p+1)}>Next</button></div></footer>
    </>}
  </section>
}
