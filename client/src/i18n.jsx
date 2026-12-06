import { createContext, useContext, useMemo, useState } from 'react';

const LANG_KEY = 'wildalert_lang';

export const LANGUAGES = [
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'kn', label: 'ಕನ್ನಡ', name: 'ಕನ್ನಡ' },
  { code: 'hi', label: 'हिन्दी', name: 'हिन्दी' },
];

const DICT = {
  en: {
    nav_report: 'Report',
    nav_track: 'Track report',
    nav_impact: 'Impact',
    nav_my_impact: 'My impact',
    nav_survey: 'Field survey',
    nav_my_cases: 'My cases',
    nav_signin: 'Sign in',
    nav_signup: 'Create account',
    nav_signout: 'Sign out',
    report_badge: 'No account required · Dispatches nearest verified responder',
    report_title: 'Report an injured animal',
    report_sub:
      'Capture or upload a photo for instant species and urgency triage, drop the location pin, and alert licensed wildlife rescuers and vets nearby.',
    step_photo: 'Photo & visual triage',
    step_animal: 'Animal type & condition',
    step_location: 'Location',
    step_contact: 'Contact (optional)',
    btn_take_photo: 'Take photo now',
    btn_upload_photo: 'Upload from device',
    btn_gps: 'Use my GPS location',
    btn_locating: 'Locating…',
    btn_send_alert: 'Send rescue alert',
    btn_sending: 'Dispatching alert…',
    btn_save_offline: 'Save offline (no signal)',
    label_describe: 'Describe what you see',
    label_landmark: 'Landmark or address (optional)',
    label_share_contact: 'Share my name and phone with the responder who accepts this case so they can reach me if needed.',
    offline_saved_title: 'Saved, will send when online.',
    offline_saved_body: 'Your location, details, and compressed photo are stored safely on this device and will send automatically when signal returns.',
    offline_banner: 'Offline mode — reports will be saved on your device and sent automatically when signal returns.',
    queued_banner: 'saved report(s) waiting for signal',
    send_now: 'Send now',
    species_bird: 'Bird',
    species_mammal: 'Mammal',
    species_reptile: 'Reptile / snake',
    species_amphibian: 'Amphibian',
    species_marine: 'Marine',
    species_other: 'Other / unsure',
    safety_heading: 'Field safety',
    safety_1: 'Keep people, children, and pets back — stress can be fatal to injured wildlife.',
    safety_2: 'Do not offer food or water unless instructed by a responder or vet.',
    safety_3: 'Never handle snakes, bats, monkeys, or large mammals directly.',
    helpline_title: 'Regional wildlife & forest helplines',
    helpline_sub: 'If no volunteer responder is nearby yet, you can call the regional helpline directly:',
  },
  kn: {
    nav_report: 'ವರದಿ ಮಾಡಿ',
    nav_track: 'ಸ್ಥಿತಿ ನೋಡಿ',
    nav_impact: 'ಪರಿಣಾಮ',
    nav_my_impact: 'ನನ್ನ ಪರಿಣಾಮ',
    nav_survey: 'ಸಮೀಕ್ಷೆ',
    nav_my_cases: 'ನನ್ನ ಪ್ರಕರಣಗಳು',
    nav_signin: 'ಲಾಗಿನ್',
    nav_signup: 'ಖಾತೆ ತೆರೆಯಿರಿ',
    nav_signout: 'ಲಾಗ್ ಔಟ್',
    report_badge: 'ಖಾತೆ ಅಗತ್ಯವಿಲ್ಲ · ಹತ್ತಿರದ ಪ್ರಮಾಣೀಕೃತ ರಕ್ಷಕರಿಗೆ ತಕ್ಷಣ ಎಚ್ಚರಿಕೆ',
    report_title: 'ಗಾಯಗೊಂಡ ಪ್ರಾಣಿಯ ಬಗ್ಗೆ ವರದಿ ಮಾಡಿ',
    report_sub:
      'ಪ್ರಾಣಿಯ ಫೋಟೋ ತೆಗೆಯಿರಿ ಅಥವಾ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ, ಸ್ಥಳವನ್ನು ಗುರುತಿಸಿ ಮತ್ತು ಹತ್ತಿರದ ಪರವಾನಗಿ ಪಡೆದ ರಕ್ಷಕರಿಗೆ ಹಾಗೂ ಪಶುವೈದ್ಯರಿಗೆ ತಿಳಿಸಿ.',
    step_photo: 'ಫೋಟೋ ಮತ್ತು AI ಗುರುತಿಸುವಿಕೆ',
    step_animal: 'ಪ್ರಾಣಿಯ ವಿಧ ಮತ್ತು ಸ್ಥಿತಿ',
    step_location: 'ಸ್ಥಳ',
    step_contact: 'ಸಂಪರ್ಕ ಮಾಹಿತಿ (ಐಚ್ಛಿಕ)',
    btn_take_photo: 'ಈಗಲೇ ಫೋಟೋ ತೆಗೆಯಿರಿ',
    btn_upload_photo: 'ಫೋನ್‌ನಿಂದ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
    btn_gps: 'ನನ್ನ GPS ಸ್ಥಳ ಬಳಸಿ',
    btn_locating: 'ಸ್ಥಳ ಹುಡುಕುತ್ತಿದೆ…',
    btn_send_alert: 'ರಕ್ಷಣಾ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಿ',
    btn_sending: 'ಕಳುಹಿಸಲಾಗುತ್ತಿದೆ…',
    btn_save_offline: 'ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿ ಉಳಿಸಿ (ಸಿಗ್ನಲ್ ಇಲ್ಲ)',
    label_describe: 'ನೀವು ಏನು ನೋಡುತ್ತಿದ್ದೀರಿ ಎಂದು ವಿವರಿಸಿ',
    label_landmark: 'ಹತ್ತಿರದ ಗುರುತು ಅಥವಾ ವಿಳಾಸ (ಐಚ್ಛಿಕ)',
    label_share_contact: 'ಪ್ರಕರಣವನ್ನು ಸ್ವೀಕರಿಸುವ ರಕ್ಷಕರಿಗೆ ಮಾತ್ರ ನನ್ನ ಹೆಸರು ಮತ್ತು ಫೋನ್ ಸಂಖ್ಯೆಯನ್ನು ಹಂಚಿಕೊಳ್ಳಲು ಒಪ್ಪುತ್ತೇನೆ.',
    offline_saved_title: 'ಉಳಿಸಲಾಗಿದೆ, ಆನ್‌ಲೈನ್ ಬಂದಾಗ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
    offline_saved_body: 'ನಿಮ್ಮ ಸ್ಥಳ, ವಿವರಗಳು ಮತ್ತು ಫೋಟೋ ಸಾಧನದಲ್ಲಿ ಸುರಕ್ಷಿತವಾಗಿ ಉಳಿದಿದೆ — ಸಿಗ್ನಲ್ ಬಂದ ತಕ್ಷಣ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಕಳುಹಿಸಲಾಗುತ್ತದೆ.',
    offline_banner: 'ಆಫ್‌ಲೈನ್ ಮೋಡ್ — ವರದಿಗಳು ಫೋನ್‌ನಲ್ಲಿ ಉಳಿಯುತ್ತವೆ ಮತ್ತು ಸಿಗ್ನಲ್ ಬಂದಾಗ ಕಳುಹಿಸಲ್ಪಡುತ್ತವೆ.',
    queued_banner: 'ವರದಿ(ಗಳು) ಕಳುಹಿಸಲು ಕಾಯುತ್ತಿವೆ',
    send_now: 'ಈಗ ಕಳುಹಿಸಿ',
    species_bird: 'ಪಕ್ಷಿ',
    species_mammal: 'ಸಸ್ತನಿ',
    species_reptile: 'ಸರೀಸೃಪ / ಹಾವು',
    species_amphibian: 'ಉಭಯಚರ',
    species_marine: 'ಜಲಚರ',
    species_other: 'ಇತರೆ / ಖಚಿತವಿಲ್ಲ',
    safety_heading: 'ಸುರಕ್ಷತಾ ಸೂಚನೆಗಳು',
    safety_1: 'ಜನರು, ಮಕ್ಕಳು ಮತ್ತು ಸಾಕುಪ್ರಾಣಿಗಳನ್ನು ದೂರವಿಡಿ — ಒತ್ತಡವು ಗಾಯಗೊಂಡ ಪ್ರಾಣಿಗೆ ಅಪಾಯಕಾರಿ.',
    safety_2: 'ರಕ್ಷಕರು ಅಥವಾ ಪಶುವೈದ್ಯರು ಹೇಳುವವರೆಗೆ ಆಹಾರ ಅಥವಾ ನೀರು ಕೊಡಬೇಡಿ.',
    safety_3: 'ಹಾವುಗಳು, ಬಾವಲಿಗಳು, ಕೋತಿಗಳು ಅಥವಾ ದೊಡ್ಡ ಪ್ರಾಣಿಗಳನ್ನು ಕೈಯಿಂದ ಮುಟ್ಟಬೇಡಿ.',
    helpline_title: 'ಪ್ರಾದೇಶಿಕ ಅರಣ್ಯ ಮತ್ತು ವನ್ಯಜೀವಿ ಸಹಾಯವಾಣಿ',
    helpline_sub: 'ಹತ್ತಿರದಲ್ಲಿ ಸ್ವಯಂಸೇವಕ ರಕ್ಷಕರು ಲಭ್ಯವಿಲ್ಲದಿದ್ದರೆ, ಈ ಸಹಾಯವಾಣಿಗೆ ಕರೆ ಮಾಡಿ:',
  },
  hi: {
    nav_report: 'रिपोर्ट करें',
    nav_track: 'स्थिति देखें',
    nav_impact: 'प्रभाव',
    nav_my_impact: 'मेरा प्रभाव',
    nav_survey: 'सर्वेक्षण',
    nav_my_cases: 'मेरे केस',
    nav_signin: 'लॉग इन',
    nav_signup: 'खाता बनाएं',
    nav_signout: 'लॉग आउट',
    report_badge: 'खाते की ज़रूरत नहीं · नज़दीकी प्रमाणित रेस्क्यूअर को अलर्ट',
    report_title: 'घायल जानवर की रिपोर्ट करें',
    report_sub:
      'प्रजाति और गंभीरता की तुरंत पहचान के लिए फ़ोटो लें या अपलोड करें, लोकेशन चुनें, और नज़दीकी लाइसेंस प्राप्त बचावकर्ताओं व डॉक्टरों को सूचित करें।',
    step_photo: 'फ़ोटो और विज़ुअल जांच',
    step_animal: 'जानवर का प्रकार और स्थिति',
    step_location: 'स्थान',
    step_contact: 'संपर्क विवरण (वैकल्पिक)',
    btn_take_photo: 'अभी फ़ोटो लें',
    btn_upload_photo: 'डिवाइस से अपलोड करें',
    btn_gps: 'मेरी GPS लोकेशन उपयोग करें',
    btn_locating: 'लोकेशन ढूंढी जा रही है…',
    btn_send_alert: 'रेस्क्यू अलर्ट भेजें',
    btn_sending: 'अलर्ट भेजा जा रहा है…',
    btn_save_offline: 'ऑफ़लाइन सहेजें (नेटवर्क नहीं है)',
    label_describe: 'आप क्या देख रहे हैं, संक्षेप में लिखें',
    label_landmark: 'आसपास की पहचान या पता (वैकल्पिक)',
    label_share_contact: 'केस स्वीकार करने वाले रेस्क्यूअर के साथ मेरा नाम और फ़ोन नंबर साझा करने की सहमति देता/देती हूँ।',
    offline_saved_title: 'सहेजा गया, ऑनलाइन आने पर भेज दिया जाएगा।',
    offline_saved_body: 'आपकी लोकेशन, विवरण और फ़ोटो सुरक्षित रूप से सहेजे गए हैं और सिग्नल आते ही अपने आप भेज दिए जाएंगे।',
    offline_banner: 'ऑफ़लाइन मोड — रिपोर्ट आपके फ़ोन में सहेजी जाएगी और नेटवर्क आने पर अपने आप भेज दी जाएगी।',
    queued_banner: 'रिपोर्ट नेटवर्क की प्रतीक्षा में हैं',
    send_now: 'अभी भेजें',
    species_bird: 'पक्षी',
    species_mammal: 'स्तनपायी',
    species_reptile: 'सरीसृप / साँप',
    species_amphibian: 'उभयचर',
    species_marine: 'समुद्री जीव',
    species_other: 'अन्य / अनिश्चित',
    safety_heading: 'सुरक्षा निर्देश',
    safety_1: 'लोगों, बच्चों और पालतू जानवरों को दूर रखें — तनाव घायल जानवर के लिए जानलेवा हो सकता है।',
    safety_2: 'बचावकर्ता या डॉक्टर की सलाह के बिना भोजन या पानी न दें।',
    safety_3: 'साँप, चमगादड़, बंदर या बड़े जंगली जानवरों को सीधे हाथ न लगाएं।',
    helpline_title: 'क्षेत्रीय वन एवं वन्यजीव हेल्पलाइन',
    helpline_sub: 'यदि पास में कोई बचावकर्ता उपलब्ध नहीं है, तो आप सीधे हेल्पलाइन पर कॉल कर सकते हैं:',
  },
};

const LangContext = createContext({ lang: 'en', setLang: () => {}, t: (k) => k });

export function LangProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return DICT[saved] ? saved : 'en';
    } catch {
      return 'en';
    }
  });

  const value = useMemo(() => {
    const setLang = (next) => {
      if (!DICT[next]) return;
      setLangState(next);
      try {
        localStorage.setItem(LANG_KEY, next);
      } catch {
        /* ignore */
      }
    };
    const t = (key) => DICT[lang]?.[key] ?? DICT.en[key] ?? key;
    return { lang, setLang, t };
  }, [lang]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);
