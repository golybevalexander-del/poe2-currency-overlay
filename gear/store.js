'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { empty, validate } = require('../renderer/gear-model');

class GearStore {
  constructor(directory) {
    this.file = path.join(directory, 'gear-loadout.json');
    this.pending = Promise.resolve();
  }
  async read() {
    try { return validate(JSON.parse(await fs.readFile(this.file, 'utf8'))); }
    catch (err) {
      if (err.code === 'ENOENT') return empty();
      throw new Error(`Could not read saved Character Gear: ${err.message}`);
    }
  }
  save(value) {
    const loadout = validate(value);
    const task = this.pending.then(async () => {
      const temporary = `${this.file}.tmp`;
      await fs.mkdir(path.dirname(this.file), { recursive: true });
      await fs.writeFile(temporary, JSON.stringify(loadout, null, 2), 'utf8');
      await fs.rename(temporary, this.file);
      return loadout;
    });
    // Keep the queue usable after a failed write; the caller still receives it.
    this.pending = task.catch(() => {});
    return task;
  }
}
module.exports = { GearStore };
