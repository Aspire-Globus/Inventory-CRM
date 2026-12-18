// Resolve labels separately from saved department IDs. Never render IDs as
// fallback names while the catalog is loading or for deleted departments.
export function userDepartmentOptions(departments,selectedIds,loading,error) {
  if(loading)return {state:'loading',selected:[],options:[],missing:false};
  if(error||!Array.isArray(departments))return {state:'error',selected:[],options:[],missing:false};
  const names=new Map(departments.map(d=>[String(d._id),d.name]).filter(([,name])=>typeof name==='string'&&name.trim()));
  const ids=new Set(selectedIds.map(String));
  const selected=[...ids].map(id=>({id,label:names.get(id)||'Unavailable department',missing:!names.has(id)}));
  const options=[...names].filter(([id])=>!ids.has(id)).map(([value,label])=>({value,label}));
  return {state:'ready',selected,options,missing:selected.some(d=>d.missing)};
}
