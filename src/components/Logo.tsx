import Image from 'next/image'

export default function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Image
      src="/narxoz-logo.png"
      alt="Narxoz Portal"
      width={870}
      height={265}
      priority
      className="h-9 w-auto sm:h-10"
      style={{ filter: dark ? 'brightness(0) invert(1)' : 'none' }}
    />
  )
}
