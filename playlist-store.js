'use strict';

// Keep the existing database and object store. A playlist is one small record
// plus a key per import, so adding tracks never rewrites the old audio.
class PlaylistStore {
  constructor(namespace) {
    this.namespace = namespace;
  }
  open() {
    if (!this.db) this.db = new Promise((resolve, reject) => {
      const request = indexedDB.open(this.namespace, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('books');
      request.onsuccess = () => {
        const base = request.result;
        base.onversionchange = () => { base.close(); this.db = null; };
        resolve(base);
      };
      request.onerror = () => reject(request.error);
    });
    return this.db;
  }
  async run(mode, operation) {
    const base = await this.open();
    return new Promise((resolve, reject) => {
      const tx = base.transaction('books', mode);
      let request;
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error || new Error('Playlist changed'));
      try { request = operation(tx.objectStore('books')); }
      catch (error) { tx.abort(); reject(error); }
    });
  }
  read(key) {
    return this.run('readonly', table => table.get(key));
  }
  async lists() {
    const range = IDBKeyRange.bound('list:', 'list:\uffff');
    const lists = await this.run('readonly', table => table.getAll(range));
    return lists.sort((a,b) => a.created - b.created);
  }
  async files(list) {
    const parts = await Promise.all(list.parts.map(key => this.read(key)));
    if (parts.some(part => !part?.length)) throw new Error('Missing playlist files');
    return parts.flat();
  }
  // Commit metadata and audio together. Reject stale edits from another tab.
  write(previous, next, files, removeIndex) {
    const key = 'list:' + (previous || next).id;
    return this.run('readwrite', table => {
      if (!previous) {
        if (files) table.add(files, next.parts[0]);
        table.add(next, key);
        return;
      }
      const request = table.get(key);
      request.onsuccess = () => {
        if (request.result?.revision !== previous.revision) {
          table.transaction.abort();
          return;
        }
        if (next && removeIndex !== undefined) {
          // Only edit the affected batch in the browser's private storage.
          // No path or write handle to the user's original file is involved.
          const trim = (part, index) => {
            const name = previous.parts[part];
            if (!name) return table.transaction.abort();
            const read = table.get(name);
            read.onsuccess = () => {
              const batch = read.result;
              if (!batch?.length) return table.transaction.abort();
              if (index >= batch.length) return trim(part + 1, index - batch.length);
              batch.splice(index, 1);
              if (batch.length) table.put(batch, name);
              else {
                table.delete(name);
                next.parts.splice(part, 1);
              }
              table.put(next, key);
            };
          };
          trim(0, removeIndex);
        } else if (next) {
          if (files) table.add(files, next.parts[next.parts.length - 1]);
          table.put(next, key);
        } else {
          for (const part of previous.parts) table.delete(part);
          table.delete(key);
        }
      };
    });
  }
}
