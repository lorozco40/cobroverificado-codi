// URLs públicas de la plataforma (sin dependencias para evitar ciclos entre módulos).
import { config } from './config.js';

export const storeUrl = (m) => `${config.baseUrl}/t/${m.slug}`;
export const payUrl = (code) => `${config.baseUrl}/p/${code}`;
export const paymentLinkUrl = (code) => `${config.baseUrl}/l/${code}`;
export const magicLinkUrl = (token) => `${config.baseUrl}/entrar/m/${token}`;

const waLink = (text) => (config.whatsapp.number ? `https://wa.me/${config.whatsapp.number}?text=${encodeURIComponent(text)}` : '');
const tgLink = (payload) => (config.telegram.botUsername ? `https://t.me/${config.telegram.botUsername}?start=${payload}` : '');

/** Links para que un cliente abra el chat del bot ya dentro de la tienda. */
export function storeChatLinks(m) {
  return { wa: waLink(`Hola, quiero pedir en ${m.name} (t_${m.slug})`), tg: tgLink(`t_${m.slug}`) };
}

/** Links para vincular el chat del comercio a una tienda creada en la web. */
export function linkChatUrls(token) {
  return { wa: waLink(`Vincular mi tienda v_${token}`), tg: tgLink(`v_${token}`) };
}

export function onboardingLinks() {
  return { wa: waLink('Quiero vender con CobroVerificado'), tg: tgLink('comercio') };
}
