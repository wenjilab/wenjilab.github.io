// Decorative line illustration for the current simulation. No patient readings are used.
function scanIllustration(respiratory){
 const seq=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
 const lobes=['M-21 60 C-13 45 -34 35 -49 47 C-67 57 -86 84 -95 110 C-105 141 -113 176 -104 192 C-94 205 -64 188 -45 183 C-18 176 -9 167 -9 147 Q-6 126 -18 113 C-28 101 -22 87 -21 60Z',
 'M21 60 C18 40 37 37 52 49 C72 65 87 85 95 116 C103 141 113 174 105 192 C99 202 78 194 58 186 Q19 174 27 158 C36 140 25 131 20 122 C13 110 21 93 21 60Z'];
 const trachea='M-6 13L-6 72 Q-6 78 -16 84 L-36 97 L-31 104 L-4 88 Q0 86 5 89 L34 106 L39 99 L15 83 Q6 77 6 70 L6 13';
 const tree=[
  'M31 101 Q43 113 51 130 L59 160 M38 109 Q47 93 48 74 M45 119 Q61 107 74 108 M51 130 Q62 128 77 138 M56 146 L46 162',
  'M48 84L38 71L35 58 M49 78L56 70 M44 96L59 91L68 84 M46 100L60 98 M51 114L65 120L81 116 M67 108L71 99 M68 134L79 128L86 128 M73 136L88 152 M53 137L47 141L40 154 M55 143L74 155L79 172 M58 157L70 177 M49 158L52 173 M57 154L59 176 M43 119L32 126',
  'M32 82L39 72 M42 98L32 88 M50 111L52 105 M74 108L79 104 M67 130L67 124 M79 129L85 137 M45 142L37 142 M68 151L78 149 M67 151L66 160 M81 145L90 143 M78 163L92 166L98 176 M87 166L94 159 M71 170L78 182 M46 161L41 167 M70 175L68 182 M43 153L35 159 M52 89L56 80 M52 87L61 88 M47 78L43 59 M44 94L33 96 M55 114L60 109 M60 99L64 94 M57 126L63 114 M70 137L75 145 M87 151L90 159 M34 127L31 137 M64 165L67 163 M49 63L50 58 M68 108L62 101'
 ];
 const ring=seq(110,i=>`<path transform="rotate(${(360*i/110).toFixed(2)})" d="M0 -129v${i%5===0?8:3}" opacity="${i%5===0 ? .82 : .44}"/>`);
 const mesh=seq(2,i=>`<g clip-path="url(#lung-${i})"><g transform="scale(${i?1:-1} 1)" stroke="#4a7799" fill="none">
   ${seq(29,j=>`<path d="M${5+j*3} 33 Q${22+j*4.2} 115 ${6+j*4.3} 210" opacity=".3" stroke-width=".52"/>`)}
   ${seq(34,j=>`<path d="M2 ${32+j*5.6} Q52 ${54+j*3} 116 ${33+j*5.6}" stroke-width=".6" opacity=".29"/>`)}
   <path d="M24 130 Q61 149 107 119 ${i?'':' M33 148 Q78 170 100 182'}" opacity=".6" stroke-width=".75"/>
  </g></g>`);
 const lungs=`<g transform="translate(306 1)" stroke-linecap="round" stroke-linejoin="round">
 <defs>${lobes.map((d,i)=>`<clipPath id="lung-${i}"><path d="${d}"/></clipPath>`).join('')}</defs>
 <g fill="url(#tissue)" stroke="#5d8bab" stroke-width="1.2">${lobes.map(d=>`<path d="${d}"/>`).join('')}</g>${mesh}
 <path d="${trachea}" stroke="#527c9d" stroke-width="1.4" fill="url(#tracheal)"/>
 <g fill="none" stroke="#517797" stroke-width=".9">${seq(12,j=>`<path d="M-6 ${15+j*5}q6 3 12 0" opacity="${.5+j*.026}"/>`)}</g>
 ${seq(2,i=>`<g transform="scale(${i?1:-1} 1)" fill="none">${tree.map((d,j)=>`<path d="${d}" stroke="#f2fbff" opacity=".55" stroke-width="${[6,3,1.5][j]}"/><path d="${d}" stroke="#3a6487" stroke-width="${[2.8,1.5,.78][j]}" opacity="${[1,.95,.82][j]}"/>`).join('')}</g>`)}
 </g>`;
 const record=`<g transform="translate(306 111) rotate(8 0 0)" stroke-linejoin="round" stroke-linecap="round">
 <rect x="-50" y="-81" width="130" height="150" rx="12" fill="url(#tissue)" stroke="#86aac5" transform="rotate(10)"/>
 <rect x="-69" y="-72" width="130" height="154" rx="12" fill="url(#tissue)" stroke="#547c9e" stroke-width="1.7"/>
 <rect x="-33" y="-82" width="56" height="20" rx="6" fill="#d2e4f3" stroke="#547c9e"/>
 <g stroke="#416e95" stroke-width="2.5" fill="none"><path d="M-46 15H-21L-12 4L-1 29L10 -7L19 15H42M-46 46H38M-46 62H16"/>
 <path stroke-width="8" d="M-4 -45v23m-11.5 -11.5h23"/></g></g>`;
 const wave='M-12 121H39Q45 121 48 115T57 121H76L84 133L95 72L106 155L117 120H128Q134 121 140 109 Q145 103 151 113 T162 121H193 M424 121H455L461 115L466 121H482L488 132L497 87L506 146L514 121H524Q529 119 534 114T546 121H574';
 return `<svg xmlns="http://www.w3.org/2000/svg" class="scan-art" viewBox="0 0 560 224" aria-hidden="true" fill="none">
 <defs><radialGradient id="tissue" cx="48%" cy="44%" r="64%"><stop offset="0" stop-color="#e4f2fb" stop-opacity=".22"/><stop offset=".68" stop-color="#90b7d2" stop-opacity=".36"/><stop offset="1" stop-color="#739ebe" stop-opacity=".78"/></radialGradient>
 <linearGradient id="tracheal"><stop stop-color="#6088a9"/><stop stop-color="#effaff" offset=".5" stop-opacity=".46"/><stop stop-color="#688eae" offset="1"/></linearGradient>
 <pattern id="pulsegrid" width="16" height="16" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".86" fill="#7ea3c2" opacity=".46"/></pattern></defs>
 <rect width="560" height="224" fill="url(#pulsegrid)" opacity=".7"/>
 <g transform="translate(306 112)" stroke="#80a6be"><circle r="117" fill="#f7fcff" fill-opacity=".17" stroke-opacity=".68"/><circle r="147" stroke-opacity=".36" stroke-width=".7"/><circle r="154" stroke-opacity=".5" stroke-width="2" stroke-dasharray="1 12"/><circle r="173" stroke-opacity=".25" stroke-width=".7"/>
 <g class="ticks" stroke-width="1">${ring}</g></g>
 <path d="${wave}" stroke="#6287a5" stroke-opacity=".58" stroke-width="1.4"/><path class="pulse-trace" d="${wave}" stroke="#386686" stroke-width="2" stroke-dasharray="26 550"/>
 ${respiratory?lungs:record}
 <g stroke="#5184a5" stroke-width=".8" opacity=".75"><path d="M114 47H178L235 92M374 147L433 178H512"/><path d="M143 172h10m-5-5v10m308-129h11m-5.5-5v10M493 66h8m-4-4v8"/></g>
 ${[[235,92],[374,147],[114,47],[512,178]].map(([x,y],i)=>`<g transform="translate(${x} ${y})" stroke="#47718d"><circle r="${i<2?6:3}"/><circle r="2" fill="#f7fdff"/>${i<2?'<circle class="echo" r="12" opacity=".48"/>':''}</g>`).join('')}
 </svg>`
}
