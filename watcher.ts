import fs from "fs";
import { join } from "path";
export class Watcher {
  private path: string;
  private intervalId?: NodeJS.Timeout;
  private fileMap: Map<string, number> = new Map();
  private events: Map<string, Function[]> = new Map();
  constructor(path: string, interval = 1000) {
    this.path = path;
    this.scanDir(this.path);
    this.intervalId = setInterval(() => {
      this.scanDir(this.path);
      this.checkDeletedFiles();
    }, interval);
  }
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
    }
  }
  private checkDeletedFiles() {
    for (const file of this.fileMap.keys()) {
      if (!fs.existsSync(file)) {
        this.fileMap.delete(file);
        this.emitEvent("remove", file);
      }
    }
  }
  on(eventName: string, callback: Function) {
    if (!this.events.has(eventName)) this.events.set(eventName, []);
    this.events.get(eventName)!.push(callback);
  }
  emitEvent(event: string, file: string) {
    const callbacks = this.events.get(event);
    if (callbacks) callbacks.forEach((fn) => fn(file));
  }
  scanDir(dir: string) {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const fullPath = join(dir, file);
      const stats = fs.statSync(fullPath);
      if (stats.isDirectory()) {
        this.scanDir(fullPath);
      } else if (stats.isFile()) {
        const mTime = stats.mtimeMs;
        if (!this.fileMap.has(fullPath)) {
          this.fileMap.set(fullPath, mTime);
          this.emitEvent("add", fullPath);
        } else if (this.fileMap.get(fullPath) !== mTime) {
          this.fileMap.set(fullPath, mTime);
          this.emitEvent("change", fullPath);
        }
      }
    }
  }
}
