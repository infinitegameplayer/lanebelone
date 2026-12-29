// A quiet line beside a form where someone may be having a hard day. It sits
// outside the form, so it stays after the note is sent. Words King-ruled; numbers
// checked 2026-12-22 (988lifeline.org, findahelpline.com). Mirror on lanebelone
// and sidequesthq.
const link: React.CSSProperties = { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '3px' }

export default function CrisisLine() {
  return (
    <p style={{ fontFamily: 'var(--font-body)', fontSize: '0.875rem', lineHeight: 1.65, color: 'var(--color-text-muted)', borderLeft: '2px solid rgba(201, 168, 76, 0.45)', paddingLeft: '0.9rem', margin: '0 0 1.5rem' }}>
      If today is a hard one, please don&rsquo;t wait for my reply. Someone will listen right now: call{' '}
      <a href="tel:988" style={link}>988</a> or <a href="sms:988" style={link}>text 988</a> in the US, or find a line near you at{' '}
      <a href="https://findahelpline.com" rel="noopener noreferrer" style={link}>findahelpline.com</a>. In an emergency, call your local emergency number.
    </p>
  )
}
