import { appOrigin } from '@/lib/sites/host'
import { RoleContactForm } from '@/components/page-editor/blocks/role-forms'
import { PracticeBudget } from './shear-budget'
import styles from './shear-practice.module.css'

export function ShearPractice() {
  return (
    <section id="practice" aria-labelledby="practice-title" className={styles.practice}>
      <div className={styles.intro}>
        <p className={styles.kicker}>Practitioner membership · Practice setup</p>
        <h2 id="practice-title">Your practice, <em>in one place.</em></h2>
        <p>We’ll help you put your practice online with Frequency. Bring one service you’d like to offer and the hours you’re available.</p>
        <ol className={styles.steps}>
          <li><strong>Get found</strong><span>Share your Spotlight profile and a website in your own name.</span></li>
          <li><strong>Get booked</strong><span>Let clients choose a time, pay and receive a confirmation.</span></li>
          <li><strong>Stay in touch</strong><span>Send a follow-up or invite clients to your next workshop.</span></li>
        </ol>
        <p className={styles.note}>Already a member? <a className="underline" href={appOrigin() + '/spaces/shearkarma/rooms'}>Open my schedule</a></p>
        <p className={styles.note}>You keep your account and contacts if you leave the Collective. Shear Karma may earn a share of your first year’s software subscription.</p>
      </div>
      <div className={styles.side}>
        <PracticeBudget />
        <details className={styles.ask}>
          <summary>Ask about practice setup</summary>
          <p>Tell us what you offer and where you’d like help. This sends an inquiry to Shear Karma. There’s no charge.</p>
          <RoleContactForm slug="shearkarma" buttonLabel="Send inquiry" topics={['Membership and setup', 'Practice setup only', 'Membership only']} />
        </details>
      </div>
    </section>
  )
}
