"use client";
import {createContext,useContext,useState} from "react";
const Context=createContext(null);
export const useScenario=()=>useContext(Context);
export function Scenario({initial,role,root,children}) {
  const [rows,setRows]=useState(initial);
  const [events,setEvents]=useState([]);
  const [read,setRead]=useState([]);
  function update(ref,patch,action,note="",delta=0) {
    setRows(previous=>previous.map(row=>row.ref===ref?{...row,...patch}:row));
    setEvents(previous=>[{id:previous.length+1,ref,action,note,delta,actor:role,time:new Date().toISOString()},...previous]);
  }
  return <Context.Provider value={{rows,events,update,role,root,read,setRead}}>{children}</Context.Provider>;
}
