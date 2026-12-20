import { APP_VERSION_LABEL } from '../constants/labels'

/**
 * Plain footer text. Must stay visually and semantically non-interactive: no role, no focus, no hover or
 * tap feedback. Pass the text color in.
 */
export function VersionLabel({ className = '', onPress }: { className?: string; onPress?: () => void }) {
  return (
    <p
      onClick={onPress}
      className={`cursor-default text-xs select-none [-webkit-tap-highlight-color:transparent] ${className}`}
    >
      {APP_VERSION_LABEL}
    </p>
  )
}
