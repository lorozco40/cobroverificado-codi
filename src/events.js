import { EventEmitter } from 'node:events';

// Bus interno: el webhook emite "order.paid" y el bot avisa al comprador y al comercio.
export const bus = new EventEmitter();
bus.setMaxListeners(50);
