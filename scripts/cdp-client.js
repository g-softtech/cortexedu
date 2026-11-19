const http = require('http');

class CDP {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.id = 0;
    this.callbacks = new Map();
    this.listeners = new Map();
  }

  on(event, handler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, []);
    }
    this.listeners.get(event).push(handler);
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new globalThis.WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.method === 'Runtime.exceptionThrown') {
          console.error('[BROWSER EXCEPTION]:', msg.params?.exceptionDetails?.text, msg.params?.exceptionDetails?.exception?.description);
        } else if (msg.method === 'Runtime.consoleAPICalled') {
          const args = (msg.params?.args || []).map((a) => a.value || a.description || '').join(' ');
          console.log(`[BROWSER CONSOLE.${msg.params?.type || 'log'}]:`, args);
        }
        if (msg.method && this.listeners.has(msg.method)) {
          for (const handler of this.listeners.get(msg.method)) {
            try { handler(msg.params); } catch (e) { console.error(e); }
          }
        }
        if (msg.id && this.callbacks.has(msg.id)) {
          const { resolve, reject } = this.callbacks.get(msg.id);
          this.callbacks.delete(msg.id);
          if (msg.error) {
            reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          } else {
            resolve(msg.result);
          }
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.callbacks.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Evaluation failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(expression, timeoutMs = 15000, pollIntervalMs = 250) {
    const expr = expression.startsWith('!!') || expression.startsWith('Boolean(')
      ? expression
      : `Boolean(${expression})`;
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const res = await this.evaluate(expr);
        if (res) return res;
      } catch (e) {
        // ignore while polling
      }
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }
    throw new Error(`Timeout waiting for expression: ${expression}`);
  }

  async captureScreenshot(filepath) {
    const fs = require('fs');
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filepath, buffer);
    return filepath;
  }

  async close() {
    if (this.ws) {
      this.ws.close();
    }
  }

  static async getTabs(port = 9222) {
    const fetchJson = (host, path = '/json/list') =>
      new Promise((resolve, reject) => {
        const req = http.get(`http://${host}:${port}${path}`, (res) => {
          let data = '';
          res.on('data', (c) => (data += c));
          res.on('end', () => {
            try {
              resolve(JSON.parse(data));
            } catch (e) {
              reject(e);
            }
          });
        });
        req.on('error', reject);
        req.setTimeout(500, () => {
          req.destroy(new Error('Timeout'));
        });
      });

    let targets;
    try {
      targets = await fetchJson('127.0.0.1');
    } catch (e1) {
      try {
        targets = await fetchJson('[::1]');
      } catch (e2) {
        throw new Error(`Failed to query Chrome targets on 127.0.0.1 and [::1]: ${e1.message} / ${e2.message}`);
      }
    }

    // Filter for page targets
    const pages = targets.filter((t) => t.type === 'page');
    if (pages.length > 0) return pages;

    // If no page target exists, open one
    try {
      const newPage = await fetchJson('127.0.0.1', '/json/new');
      return [newPage];
    } catch {
      return targets;
    }
  }
}

module.exports = { CDP };
