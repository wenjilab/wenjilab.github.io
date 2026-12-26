// Small chart illustration in the active plan strip. No clinical readings.
function scanIllustration(){
 return `<svg class="scan-art" viewBox="0 0 70 62" fill="none" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
 <defs>
  <linearGradient id="chart-cover" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8bc6f2"/><stop offset="1" stop-color="#336fbe"/></linearGradient>
  <linearGradient id="chart-sheet" x1=".2" y1="0" x2=".8" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e6f4ff"/></linearGradient>
 </defs>
 <g stroke-linejoin="round" stroke-linecap="round">
 <path d="M9 21Q9 16 14 16H44Q48 16 48 20V50H11Q9 50 9 47Z" fill="#b6d9f6" transform="rotate(-10 20 50)"/>
 <g transform="rotate(7 35 31)">
 <rect x="15" y="7" width="40" height="50" rx="6" fill="url(#chart-cover)" stroke="#6fa6dd"/>
 <rect x="19" y="11" width="32" height="42" rx="3" fill="url(#chart-sheet)"/>
 <path d="M28 7h3a4 4 0 0 1 8 0h3a2 2 0 0 1 2 2v4H26V9q0-2 2-2Z" fill="#2867ad"/>
 <path d="M33.5 7.5h3" stroke="#bde8ff" stroke-width="2"/>
 <path d="M24 28h5l3-6 4 12 4-9 2 3h4" stroke="#2a72b9" stroke-width="2"/>
 <path d="M25 39h18M25 45h12" stroke="#9ebfe3" stroke-width="2"/>
 </g>
 <circle cx="52" cy="44" r="11" fill="#168a90" stroke="#f1faff" stroke-width="2.4"/>
 <path d="M52 39.5v9m-4.5-4.5h9" stroke="white" stroke-width="2.8"/>
 </g></svg>`
}
