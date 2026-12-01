// Line icons for the device cards. Colour comes from currentColor: muted when the device is
// disconnected, accent when connected. The card title already names the device, so the icon is decorative.

export type DeviceIconKind = 'trainer' | 'heartRate'

export function DeviceIcon({ kind, connected, size = 'size-7' }: { kind: DeviceIconKind; connected: boolean; size?: string }) {
  return (
    <svg
      data-testid="device-icon"
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      className={`${size} shrink-0 transition-colors duration-200 motion-reduce:transition-none ${connected ? 'text-accent' : 'text-muted'}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {kind === 'trainer' ? (
        <>
          {/* wheels, frame, saddle and handlebar */}
          <circle cx="5.5" cy="11" r="3.5" />
          <circle cx="18.5" cy="11" r="3.5" />
          <path d="M5.5 11 L9.5 5.5 H15 L18.5 11 M9.5 5.5 L12 11 H5.5" />
          <path d="M8 4 H11 M15 5.5 L14 3.5 H16" />
          {/* trainer stand: roller under the rear wheel, a base and two legs */}
          <circle cx="5.5" cy="16.5" r="1.5" />
          <path d="M5.5 18 V20 M2 20 H9 M5.5 20 L12 20 M18.5 14.5 L18.5 20 M15 20 H22" />
        </>
      ) : (
        <>
          <path d="M12 20 C5 15 3 11.5 3 8.5 A4.5 4.5 0 0 1 12 7 A4.5 4.5 0 0 1 21 8.5 C21 11.5 19 15 12 20 Z" />
          <path d="M6.5 11.5 H9 L10.5 9 L13 14 L14.5 11.5 H17.5" />
        </>
      )}
    </svg>
  )
}
