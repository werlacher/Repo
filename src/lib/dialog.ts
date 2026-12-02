/** A small modal with buttons, built without React so any code can await it. Resolves with the chosen button's value, or `cancel` on Escape / backdrop. */
export function choose<T extends string>(title: string, message: string, buttons: { label: string; value: T; primary?: boolean }[], cancel: T): Promise<T> {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const box = document.createElement('div');
    box.className = 'modal modal-small';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', title);
    const h = document.createElement('h2');
    h.textContent = title;
    const p = document.createElement('p');
    p.textContent = message;
    const row = document.createElement('div');
    row.className = 'modal-actions';
    const done = (v: T) => {
      window.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(cancel); }
    };
    let first: HTMLButtonElement | null = null;
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = b.primary ? 'primary-btn' : 'secondary-btn';
      btn.textContent = b.label;
      btn.onclick = () => done(b.value);
      if (b.primary) first = btn;
      row.appendChild(btn);
    }
    box.append(h, p, row);
    backdrop.appendChild(box);
    backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) done(cancel); });
    window.addEventListener('keydown', onKey, true);
    document.body.appendChild(backdrop);
    (first ?? row.querySelector('button'))?.focus();
  });
}
