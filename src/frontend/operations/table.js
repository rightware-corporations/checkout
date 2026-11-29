"use client";
import {useState} from "react";
export function Table({headers,records,label="Pesquisar",empty="Sem registos neste contexto."}) {
  const [query,setQuery]=useState("");
  const result=records.filter(r=>r.keywords.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <section><label>{label}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {result.length?<table><thead><tr>{headers.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead><tbody>{result.map(row=><tr key={row.id}>{row.cells.map((value,i)=><td key={headers[i]} data-label={headers[i]}>{value}</td>)}</tr>)}</tbody></table>:<p role="status">{query?"Sem resultados para a pesquisa.":empty}</p>}</section>;
}
export function record(id,...cells) {
  return {id,cells,keywords:cells.filter(v=>["string","number"].includes(typeof v)).join(" ")};
}
