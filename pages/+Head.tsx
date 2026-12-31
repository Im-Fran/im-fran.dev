import favicon from '../assets/images/favicon.png'
import './fonts.css'

export function Head() {
  return (
    <>
      <link rel="icon" type="image/png" href={favicon} />
      <link rel="apple-touch-icon" href={favicon} />
    </>
  )
}
