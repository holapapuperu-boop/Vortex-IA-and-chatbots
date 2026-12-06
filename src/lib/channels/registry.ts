import { baileysAdapter } from './baileys'
import { metaAdapter } from './meta'
import { twilioAdapter } from './twilio'
import type { ChannelAdapter } from './types'

// Proveedores disponibles. El PRIMERO es el predeterminado: Baileys (WhatsApp por QR, sin verificación de Meta) para arrancar;
// Twilio y la API oficial de Meta quedan listos para cuando el negocio tenga sus documentos.
// Para agregar otro (360dialog, Gupshup, etc.): crear su adaptador (ver twilio.ts) y añadirlo aquí. Nada más del sistema cambia.
export const ADAPTERS: Record<string, ChannelAdapter> = {
  [baileysAdapter.id]: baileysAdapter,
  [twilioAdapter.id]: twilioAdapter,
  [metaAdapter.id]: metaAdapter,
}

export const getAdapter = (id: string): ChannelAdapter | null => (Object.prototype.hasOwnProperty.call(ADAPTERS, id) ? ADAPTERS[id] : null)
export const listAdapters = (): ChannelAdapter[] => Object.values(ADAPTERS)

/**
 * Valor de `organizations.whatsapp_provider` → id del adaptador. Elegir el proveedor de un negocio es SOLO esto: el motor de IA,
 * las conversaciones y el panel no cambian. Para sumar otro motor (Meta Cloud API ya está; 360dialog, Gupshup…): su adaptador
 * (ver twilio.ts), su entrada en ADAPTERS y aquí su nombre (y en el CHECK de la columna, migración 016).
 */
export const PROVIDER_ADAPTER: Record<string, string> = { baileys: 'baileys', twilio: 'twilio', meta_official: 'meta' }

export const adapterIdOf = (whatsappProvider: string | null | undefined): string => PROVIDER_ADAPTER[whatsappProvider ?? 'baileys'] ?? 'baileys'
