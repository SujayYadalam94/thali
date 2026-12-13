// Minimal IndexedDB wrapper. Everything stays on this device.
let opening;
function open() {
  return (opening ||= new Promise((res, rej) => {
    const r = indexedDB.open('thali', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('meals', { keyPath: 'id' }).createIndex('day', 'day');
      d.createObjectStore('foods', { keyPath: 'id' });
      d.createObjectStore('fasts', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
async function tx(store, mode, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
export const all = (s) => tx(s, 'readonly', (o) => o.getAll());
export const byIndex = (s, i, range) => tx(s, 'readonly', (o) => o.index(i).getAll(range));
export const put = (s, v) => tx(s, 'readwrite', (o) => o.put(v));
export const del = (s, id) => tx(s, 'readwrite', (o) => o.delete(id));
export const clear = (s) => tx(s, 'readwrite', (o) => o.clear());
