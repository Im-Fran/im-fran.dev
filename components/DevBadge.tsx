import { useEffect, useState } from 'react'

// Pages are pre-rendered once for every environment, so the Worker says which one this is.
export function DevBadge() {
  const [isDev, setIsDev] = useState(false)

  useEffect(() => {
    fetch('/api/version')
      .then((res) => res.json())
      .then((data: { environment?: string }) => setIsDev(data.environment === 'development'))
      .catch(() => {})
  }, [])

  return isDev ? <p className="env">Development Environment</p> : null
}
