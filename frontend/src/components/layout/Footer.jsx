import './Footer.css'
import logo from '../../assets/smart-campus-queue-logo.png'

export default function Footer() {
  return (
    <footer className="global-footer">
      <div className="global-footer__inner">
        <span className="global-footer__year">© 2027</span>
        <p className="global-footer__project">مشروع كلية التربية النوعية • جامعة المنصورة</p>
        <a className="global-footer__brand" href="#top" aria-label="Smart Campus Queue">
          <span>Smart Campus Queue</span>
          <img src={logo} alt="" />
        </a>
      </div>
    </footer>
  )
}
