export function MachineGlyph({ name, selected = false }: { name: string; selected?: boolean }) {
  const color = selected ? '#3165dd' : '#718298'
  const rack = /rack|shelf|pallet/i.test(name), round = /tank|silo|fan|pump|mixer/i.test(name)
  return <svg width="62" height="42" viewBox="0 0 76 48" fill="none" aria-hidden="true">
    <rect x="6" y="5" width="64" height="38" rx="3" fill={selected ? '#edf3ff' : '#f0f4f8'} />
    {round ? <><circle cx="38" cy="24" r="14" stroke={color} strokeWidth="1.5"/><circle cx="38" cy="24" r="7" stroke={color}/><path d="M38 7v8m0 18v8M21 24h9m16 0h9" stroke={color}/></> : rack ? <><rect x="14" y="13" width="48" height="22" stroke={color} strokeWidth="1.5"/>{[26,38,50].map(x=><path key={x} d={`M${x} 13v22`} stroke={color}/>)}<path d="M14 24h48" stroke={color}/></> : <><rect x="14" y="13" width="48" height="22" rx="1" stroke={color} strokeWidth="1.5"/><rect x="19" y="17" width="10" height="14" rx="1" fill={color} opacity=".25"/><path d="M34 24h22M39 19v10M54 20v8" stroke={color} strokeWidth="1.5"/><path d="M19 36v3m38-3v3" stroke={color}/></>}
  </svg>
}
