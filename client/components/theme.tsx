'use client';
import { useEffect, useState } from 'react';
import { Icon } from './icons';

const KEY = 'projx-theme';
/** Inline script for <head> so the saved theme applies before paint. */
export const themeScript = `try{if(localStorage.getItem('${KEY}')==='dark')document.documentElement.dataset.px='dark'}catch(e){}`;

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.dataset.px === 'dark'), []);
  const flip = () => {
    const next = !dark;
    setDark(next);
    if (next) document.documentElement.dataset.px = 'dark'; else delete document.documentElement.dataset.px;
    try { localStorage.setItem(KEY, next ? 'dark' : 'light'); } catch {}
  };
  const label = `Switch to ${dark ? 'light' : 'dark'} mode`;
  return <button className="ib" onClick={flip} aria-label={label} title={label}><Icon n={dark ? 'sun' : 'moon'} w={2} /></button>;
}
