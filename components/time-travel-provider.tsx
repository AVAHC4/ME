'use client'

import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

export type Era = '1999' | '2010' | '2026'

export type TransitionOrigin = HTMLElement | { x: number; y: number } | null

interface TimeTravelContextType {
    era: Era
    setEra: (era: Era, origin?: TransitionOrigin) => void
}

const TimeTravelContext = createContext<TimeTravelContextType>({
    era: '2026',
    setEra: () => { },
})

export function useTimeTravel() {
    return useContext(TimeTravelContext)
}

function applyEraToRoot(era: Era) {
    const root = document.documentElement
    if (era === '2026') {
        root.removeAttribute('data-era')
    } else {
        root.setAttribute('data-era', era)
    }
    localStorage.setItem('time-travel-era', era)
}

function cleanupTransitionStyles(root: HTMLElement) {
    root.removeAttribute('transition-style')
    root.removeAttribute('data-time-travel-vt')
    root.style.removeProperty('--time-travel-x')
    root.style.removeProperty('--time-travel-y')
    root.style.removeProperty('--time-travel-radius')
}

function computeRadiusPercent(width: number, height: number, maxX: number, maxY: number) {
    const endRadiusPx = Math.hypot(maxX, maxY)
    const refLength = Math.hypot(width, height) / Math.SQRT2
    return refLength > 0
        ? Math.max(125, Math.ceil((endRadiusPx / refLength) * 100) + 1)
        : 125
}

function getTransitionOrigin(origin?: TransitionOrigin) {
    const width = window.innerWidth
    const height = window.innerHeight
    let x = width / 2
    let y = height / 2

    if (origin instanceof HTMLElement) {
        const rect = origin.getBoundingClientRect()
        x = rect.left + rect.width / 2
        y = rect.top + rect.height / 2
    } else if (origin && typeof origin.x === 'number' && typeof origin.y === 'number') {
        x = origin.x
        y = origin.y
    }

    const maxX = Math.max(x, width - x)
    const maxY = Math.max(y, height - y)
    const endRadiusPercent = computeRadiusPercent(width, height, maxX, maxY)

    return { x, y, endRadiusPercent, maxX }
}

export function TimeTravelProvider({ children }: { children: React.ReactNode }) {
    const [era, setEraState] = useState<Era>(() => {
        if (typeof window !== 'undefined') {
            const stored = localStorage.getItem('time-travel-era') as Era | null
            if (stored && ['1999', '2010', '2026'].includes(stored)) {
                return stored
            }
        }
        return '2026'
    })
    const [mounted, setMounted] = useState(false)
    const activeTransitionRef = useRef<ViewTransition | null>(null)
    const fallbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(() => {
        setMounted(true)
        return () => {
            if (fallbackTimeoutRef.current) {
                clearTimeout(fallbackTimeoutRef.current)
            }
            activeTransitionRef.current?.skipTransition()
            cleanupTransitionStyles(document.documentElement)
        }
    }, [])

    useEffect(() => {
        if (!mounted) return
        applyEraToRoot(era)
    }, [era, mounted])

    const setEra = (newEra: Era, origin?: TransitionOrigin) => {
        if (newEra === era) return

        const root = document.documentElement
        const { x, y, endRadiusPercent, maxX } = getTransitionOrigin(origin)

        if (fallbackTimeoutRef.current) {
            clearTimeout(fallbackTimeoutRef.current)
            fallbackTimeoutRef.current = null
        }

        if (activeTransitionRef.current) {
            activeTransitionRef.current.skipTransition()
            activeTransitionRef.current = null
        }

        if (typeof document.startViewTransition === 'function') {
            root.style.setProperty('--time-travel-x', `${x}px`)
            root.style.setProperty('--time-travel-y', `${y}px`)
            root.style.setProperty('--time-travel-radius', `${endRadiusPercent}%`)
            root.setAttribute('data-time-travel-vt', 'true')
            root.setAttribute('transition-style', 'in:circle:center')

            const transition = document.startViewTransition(() => {
                applyEraToRoot(newEra)
                flushSync(() => {
                    setEraState(newEra)
                })
            })

            activeTransitionRef.current = transition

            transition.ready.catch(() => { })
            transition.finished
                .catch(() => { })
                .finally(() => {
                    if (activeTransitionRef.current === transition) {
                        activeTransitionRef.current = null
                        cleanupTransitionStyles(root)
                    }
                })
            return
        }

        const docY = y + window.scrollY
        const docHeight = Math.max(window.innerHeight, root.scrollHeight)
        const docMaxY = Math.max(docY, docHeight - docY)
        const docEndRadiusPercent = computeRadiusPercent(root.clientWidth || window.innerWidth, docHeight, maxX, docMaxY)

        cleanupTransitionStyles(root)
        void root.offsetWidth
        root.style.setProperty('--time-travel-x', `${x}px`)
        root.style.setProperty('--time-travel-y', `${docY}px`)
        root.style.setProperty('--time-travel-radius', `${docEndRadiusPercent}%`)
        applyEraToRoot(newEra)
        setEraState(newEra)
        root.setAttribute('transition-style', 'in:circle:center')

        fallbackTimeoutRef.current = setTimeout(() => {
            fallbackTimeoutRef.current = null
            cleanupTransitionStyles(root)
        }, 2500)
    }

    return (
        <TimeTravelContext.Provider value={{ era, setEra }}>
            {children}
        </TimeTravelContext.Provider>
    )
}
