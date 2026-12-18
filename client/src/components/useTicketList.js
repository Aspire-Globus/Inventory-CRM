import {useEffect,useState,useRef,useCallback} from 'react';
import {api} from '../api.js';

// Keep the table visible on background refresh; a filter change resets the view.
export function useTicketList(params,scope) {
  const key=JSON.stringify({params,scope});
  const [state,setState]=useState({key:null,data:null,loading:true,error:null});
  const refreshRef=useRef(()=>{});
  useEffect(()=>{
    let active=true, sequence=0;
    setState({key,data:null,loading:true,error:null});
    const refresh=async()=>{
      const call=++sequence;
      try {
        const data=await api.tickets(JSON.parse(key).params);
        if(active&&call===sequence)setState({key,data,loading:false,error:null});
      }catch(error){
        if(active&&call===sequence)setState(s=>s.key===key&&s.data?s:{key,data:null,loading:false,error});
      }
    };
    refreshRef.current=refresh;
    refresh();
    const timer=setInterval(refresh,10000);
    const onChange=e=>{if(/\/(tickets|notifications)(\/|$)/.test(e.detail?.path||''))refresh();};
    window.addEventListener('data:changed',onChange);
    window.addEventListener('notifications:changed',refresh);
    window.addEventListener('focus',refresh);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('data:changed',onChange);window.removeEventListener('notifications:changed',refresh);window.removeEventListener('focus',refresh);};
  },[key]);
  const reload=useCallback(()=>refreshRef.current(),[]);
  return {...(state.key===key?state:{data:null,loading:true,error:null}),reload};
}
