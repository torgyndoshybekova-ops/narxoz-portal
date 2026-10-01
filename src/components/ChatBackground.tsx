'use client'
export type { BackgroundType } from "./PortalBackground"
import PortalBackground, { BackgroundType } from './PortalBackground'

export default function ChatBackground({ type = 'narxoz-x' }: { type?: BackgroundType }) {
  return <PortalBackground type={type} />
}
