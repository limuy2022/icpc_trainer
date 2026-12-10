import type { SVGProps } from "react"

export function IcpcBalloon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 48" width="20" height="30" fill="none" aria-hidden="true" {...props}>
      <path d="M16 31c-5 5 5 6 1 11l-2 3" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      <path d="m16 27-3 5h6l-3-5Z" fill="currentColor" />
      <path d="M29 14c0 8-6 15-13 15S3 22 3 14a13 13 0 1 1 26 0Z" fill="currentColor" />
      <path d="M8 13a8 8 0 0 1 5-7" stroke="white" strokeOpacity=".65" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

export function IcpcBalloonCluster() {
  return (
    <span className="icpc-balloon-cluster" aria-hidden="true">
      <IcpcBalloon />
      <IcpcBalloon />
      <IcpcBalloon />
    </span>
  )
}
