import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { RepoMindMark } from '../../icons'

import './SiteHeader.scss'

interface SiteHeaderProps {
  children: ReactNode
}

export function SiteHeader({ children }: SiteHeaderProps) {
  return (
    <header className="rmTopbar">
      <Link aria-label="RepoMind home" className="rmBrand" to="/">
        <RepoMindMark className="rmBrandMark" />
        <span>repomind</span>
      </Link>
      {children}
    </header>
  )
}
