import type { ButtonHTMLAttributes } from 'react'
import { unlockAudio } from '../bell'

/** iPhones (iOS 17.4 on) have native switches, and flipping one with the finger is the only way a web app gets a light tap of the phone. */
const HAS_SWITCH = 'switch' in HTMLInputElement.prototype

interface Props extends Pick<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title' | 'disabled'> {
  checked: boolean
  /** Not its turn yet: it shows as locked, and a tap only says why. */
  locked: boolean
  onToggle(): void
}

/**
 * The round ✓ that marks a set as done. On an iPhone an invisible switch lies over it and takes
 * the finger's tap, for the phone's light tap (screen readers still use the button itself).
 */
export function CheckButton({ checked, locked, onToggle, disabled, ...rest }: Props) {
  return (
    <span className="check-box">
      <button
        {...rest}
        className={checked ? 'check-button checked' : locked ? 'check-button locked' : 'check-button'}
        aria-pressed={checked}
        aria-disabled={locked ? true : undefined}
        disabled={disabled}
        onClick={onToggle}
      >
        ✓
      </button>
      {HAS_SWITCH && !disabled && !locked && (
        <input type="checkbox" {...{ switch: '' }} className="check-switch" aria-hidden="true" tabIndex={-1} onTouchEnd={unlockAudio} onChange={onToggle} />
      )}
    </span>
  )
}
