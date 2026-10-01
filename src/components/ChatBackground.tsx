'use client'

import PortalBackground, { BackgroundType } from './PortalBackground'

export default function ChatBackground({ type = 'narxoz-x' }: { type?: BackgroundType }) {
  return <PortalBackground type={type} />
}
