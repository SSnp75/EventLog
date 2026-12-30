'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { nearestPlace, type Place } from '@/lib/places/place'

const UNAVAILABLE = 'Location unavailable. Choose a city instead.'

// Reads the browser position only after a click. The coordinates stay in the browser: only the
// chosen place slug is put in the URL.
export function PlaceFinder({ places }: { places: Place[] }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMessage(UNAVAILABLE)
      return
    }
    setPending(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setPending(false)
        const place = nearestPlace(places, { lat: position.coords.latitude, lng: position.coords.longitude })
        if (place) {
          router.push(`/?place=${encodeURIComponent(place.slug)}`)
        } else {
          setMessage(UNAVAILABLE)
        }
      },
      () => {
        setPending(false)
        setMessage(UNAVAILABLE)
      },
    )
  }

  return (
    <div className="place-finder">
      <button type="button" onClick={useMyLocation} disabled={pending}>
        Use my location
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  )
}
