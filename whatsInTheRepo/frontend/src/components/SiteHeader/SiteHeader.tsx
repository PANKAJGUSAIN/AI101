import type { ReactNode } from 'react'

import { RepoMindMark } from '../../icons'
import { ThemeLink } from '../ThemeLink'

import styles from "./SiteHeader.module.scss"

interface SiteHeaderProps {
  children: ReactNode
}

export function SiteHeader({ children }: SiteHeaderProps) {
  return (
    <header className={styles.rmTopbar}>
      <ThemeLink aria-label="RepoMind home" className={styles.rmBrand} to="/">
        <RepoMindMark className={styles.rmBrandMark} />
        <span>repomind</span>
      </ThemeLink>
      {children}
    </header>
  )
}
