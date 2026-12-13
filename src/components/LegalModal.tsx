import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

export function LegalModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="legal-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="close">
          ×
        </button>
        <h2>{t('legal.title')}</h2>

        <h4>{t('legal.disclaimerT')}</h4>
        <p>{t('legal.disclaimer')}</p>

        <h4>{t('legal.dataT')}</h4>
        <ul>
          <li>Hyrule Compendium API (MIT)</li>
          <li>savage13/cooking (BSD-2)</li>
          <li>tingod/totk (CC-BY-SA-4.0)</li>
          <li>Castersen/TOTK-Cooking-Guide, MattXcz/TOTK-Recipe-Finder (MIT), zealousAnemone/recipes-totk</li>
          <li>MiamiCrypto Breath-of-the-Wild-Data</li>
          <li>zeldatearsofthekingdom.wiki.fextralife.com</li>
        </ul>

        <h4>{t('legal.imagesT')}</h4>
        <ul>
          <li>marcrobledo/savegame-editors (MIT)</li>
          <li>TOTKSheet/TOTKImages</li>
          <li>zeldawiki.wiki</li>
          <li>{t('legal.imagesNote')}</li>
        </ul>

        <h4>{t('legal.techT')}</h4>
        <ul>
          <li>React + TypeScript + Vite, i18next</li>
          <li>Fonts: Cinzel & Alegreya Sans (Google Fonts, OFL)</li>
          <li>{t('legal.aiNote')}</li>
        </ul>

        <h4>{t('legal.licenseT')}</h4>
        <p>{t('legal.license')}</p>
      </div>
    </div>
  )
}
