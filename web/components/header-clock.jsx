'use client';

import { useEffect, useState } from 'react';

// Live header clock in the viewer's own time zone ("14:32 CT", "15:32 ET").
// The zone comes from the browser, so it is right wherever the user is.
export function HeaderClock() {
  const [time, setTime] = useState('');

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const hm = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
      const zone = (now.toLocaleTimeString('en-US', { timeZoneName: 'short' }).match(/[A-Z]{2,5}[+-]?\d*$/) || [''])[0];
      setTime(zone ? hm + ' ' + zone : hm);
    };
    tick();
    const t = setInterval(tick, 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <span className="font-mono text-[11px] tabular-nums text-[#5F6B85]" suppressHydrationWarning>
      {time}
    </span>
  );
}
