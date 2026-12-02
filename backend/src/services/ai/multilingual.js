/**
 * Multilingual pre-processing for the LotFlow rules engine.
 *
 * Speech recognition returns text in whatever language / script the associate spoke
 * ("गाड़ी 2847 रो बी पोजीशन 12", "gaadi 2847 row B mein hai", "ವಾಹನ 2847 ...").
 * The rules engine understands English, so this turns Indic scripts, Hinglish and native
 * digits into plain English tokens first. Anything it does not know is left untouched.
 *
 * Coverage: Hindi + Hinglish and Marathi (full), Kannada / Tamil / Telugu (core vocabulary),
 * native digits for every major Indian script. For free-form speech in any other language the
 * LLM path (AI_API_KEY) is the right tool; this is the offline fallback.
 */

// Strip zero-width joiners and the nukta so spelling variants (ज़/ज, ड़/ड) compare equal.
const fold = (s) => String(s).normalize('NFC').replace(/[\u200b-\u200d\u093c]/g, '');

const DIGIT_BASES = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

/** Arabic-Indic, Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam digits -> 0-9 */
export function nativeDigitsToAscii(text) {
  let out = '';
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    const base = DIGIT_BASES.find((b) => cp >= b && cp <= b + 9);
    out += base === undefined ? ch : String(cp - base);
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** [ 'alt1|alt2|...', 'english replacement' ] -> compiled whole-word rule. Longest alternative wins. */
function rule(alts, replacement, { raw = false } = {}) {
  const list = alts
    .split('|')
    .map(fold)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((a) => (raw ? a : esc(a).replace(/ +/g, '\\s+')));
  const re = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}_])(?:${list.join('|')})(?![\\p{L}\\p{M}\\p{N}_])`, 'giu');
  return [re, ` ${replacement} `];
}

const RULES = [
  // Hinglish "do" (= two) only when it sits next to another Hinglish digit word; must run before digit words are replaced.
  [/(?<![\p{L}\p{M}\p{N}_])do(?=\s+(?:ek|teen|char|paanch|panch|chhe|saat|aath|nau|shunya)(?![\p{L}\p{N}_]))/giu, ' two '],
  [/(?<=(?:^|\s)(?:ek|teen|char|paanch|panch|chhe|saat|aath|nau|shunya)\s+)do(?![\p{L}\p{M}\p{N}_])/giu, ' two '],

  /* ---------- multi-word phrases first ---------- */
  rule('बिक गई|बिक गयी|बिक गया|बिक चुकी|बिक चुका|बेच दी|बेच दिया|सोल्ड हो गई|सोल्ड हो गयी|सोल्ड हो गया|सोल्ड|bik gayi|bik gaya|bik gai|bik chuki|bik chuka|sold ho gayi|sold ho gaya|sold ho gai|ಮಾರಾಟವಾಗಿದೆ|விற்கப்பட்டது|అమ్ముడైంది|मराठी विकली गेली|विकली गेली|विकली गेले', 'is sold'),
  rule('होल्ड पर रखो|होल्ड पर रखें|होल्ड पर रख दो|होल्ड पर रखना|होल्ड में रखो|होल्ड कर दो|होल्ड करो|रोक दो|hold pe rakho|hold par rakho|hold mein rakho|hold kar do|hold karo|होल्ड|ಹೋಲ್ಡ್|ஹோல்ட்|హోల్డ్', 'put it on hold'),
  rule('फ्रंट लाइन रेडी|फ्रंटलाइन रेडी|फ्रंट लाइन तैयार|बिक्री के लिए तैयार|सेल के लिए तैयार|बिकने के लिए तैयार|बिकने को तैयार|बिक्री के लिए रेडी|सेल के लिए रेडी|frontline ready|bikri ke liye taiyaar|bikri ke liye tayyar|sale ke liye taiyaar|sale ke liye tayyar|taiyaar hai|tayyar hai|तैयार है|रेडी है', 'front line ready'),
  rule('सब ठीक है|सब ठीक|सब कुछ ठीक|सब बढ़िया|ठीक ठाक|अच्छी हालत में|अच्छी कंडीशन में|कोई दिक्कत नहीं|कोई समस्या नहीं|कोई नुकसान नहीं|कोई डैमेज नहीं|sab theek|sab thik|sab badhiya|sab sahi|theek thaak|koi dikkat nahi|koi problem nahi|koi damage nahi|koi issue nahi', 'all good'),
  rule('स्टार्ट नहीं हो रहा|स्टार्ट नहीं हो रही|चालू नहीं हो रहा|चालू नहीं हो रही|start nahi ho raha|start nahi ho rahi|chalu nahi ho raha|chalu nahi ho rahi', 'not starting'),
  rule('ठंडा नहीं कर रहा है|ठंडा नहीं कर रही है|ठंडा नहीं कर रहा|ठंडा नहीं कर रही|ठंडक नहीं|thanda nahi kar raha|thanda nahi kar rahi|thanda nahi', 'not cooling'),
  rule('काम नहीं कर रहा है|काम नहीं कर रही है|काम नहीं कर रहा|काम नहीं कर रही|काम नहीं करता है|काम नहीं करती है|काम नहीं करता|काम नहीं करती|चल नहीं रहा|चल नहीं रही|kaam nahi kar raha|kaam nahi kar rahi|kaam nahi karta|kaam nahi karti|kaam nahin kar raha|kaam nahin kar rahi|chal nahi raha|chal nahi rahi|खराब हो गया|खराब हो गई|खराब है|खराब|kharab hai|kharab', 'not working'),
  rule('हवा कम है|हवा कम|कम हवा|हवा नहीं है|हवा नहीं|हवा निकल गई|हवा निकल रही|hawa kam hai|hawa kam|kam hawa|hawa nahi|hawa nikal gayi|ಗಾಳಿ ಕಡಿಮೆ|காற்று குறைவு|காற்று குறைவாக|గాలి తక్కువ', 'low air'),
  rule('पिचक गया|पिचक गई|पिचक गयी|pichak gaya|pichak gayi', 'dent'),
  rule('चटक गया|चटक गई|चटक गयी|chatak gaya|chatak gayi', 'cracked'),
  rule('टूट गया|टूट गई|टूट गयी|टूट गए|toot gaya|toot gayi|toot gai', 'broken'),
  rule('बंद हो गई|बंद हो गया|बंद पड़ी|बंद पड़ा|band ho gayi|band ho gaya|band padi|band pada', 'dead'),
  rule('वार्निंग लाइट|वार्निंग लैंप|चेतावनी लाइट|चेक इंजन|warning light', 'warning light'),
  rule('ड्राइवर साइड|ड्राइवर की तरफ|ड्राइवर वाला|ड्राइवर वाली|driver ki taraf', 'driver side'),
  rule('पैसेंजर साइड|पैसेंजर की तरफ|passenger ki taraf', 'passenger side'),
  rule('साइड मिरर|सायड मिरर', 'side mirror'),
  rule('टेल लाइट|टेललाइट|टेल लैंप|टेललैंप', 'tail light'),
  rule('फॉग लैंप|फॉग लाइट|फॉग लाईट', 'fog lamp'),
  rule('हेड लाइट|हेडलाइट|हेडलाईट|हेडलैंप|हेड लैंप', 'headlight'),
  rule('चार्जिंग पोर्ट|charging port', 'charging port'),
  rule('आधा टैंक|आधी टंकी|आधा भरा|आधी भरी|aadha tank|aadhi tanki', 'half tank'),
  rule('चौथाई टैंक|चौथाई टंकी|chauthai tank', 'quarter tank'),
  rule('पूरा भरा|फुल टैंक|फुल टंकी|टैंक फुल|टंकी फुल|tank full|पूरी भरी', 'full tank'),
  rule('एयर कंडीशनर|एयरकंडीशनर|एयर कंडीशन|ए सी|एसी|ಎಸಿ|ஏசி|ఏసీ', 'ac'),
  rule('इंस्पेक्शन करो|जांच करो|जाँच करो', 'inspection'),
  rule('की जरूरत है|की जरूरत|जरूरत है|चाहिए|ki zaroorat hai|ki zarurat hai|ki zaroorat|zaroorat hai|chahiye', 'needs'),
  rule('के लिए|के लिये|के वास्ते|ke liye|ke lie', 'for'),
  rule('भेज दो|भेज दीजिए|भेज दीजिये|भेजिए|भेजिये|भेजो|भेजें|भेजना|भेज|ले जाओ|ले जाइए|ले जाना|bhej do|bhej dijiye|bhej dena|bhejo|bhejiye|bhejein|bhejna|bhej|le jao|le jaiye|पाठवा|पाठव|ಕಳುಹಿಸಿ|ಕಳಿಸಿ|ಕಳುಹಿಸು|அனுப்பு|அனுப்புங்கள்|அனுப்பவும்|పంపండి|పంపించండి|పంపు', 'send'),

  /* ---------- numbers (Hindi, Hinglish) -> English number words handled by the engine ---------- */
  rule('पच्चीस', 'twenty five'),
  rule('पैंतीस', 'thirty five'),
  rule('पैंतालीस', 'forty five'),
  rule('पचहत्तर', 'seventy five'),
  rule('शून्य|जीरो|shunya', 'zero'),
  rule('एक|ek', 'one'),
  rule('दो', 'two'),
  rule('तीन|teen', 'three'),
  rule('चार|char', 'four'),
  rule('पांच|पाँच|पाच|paanch|panch', 'five'),
  rule('छह|छः|छ:|छे|छै|chhe|chheh|chhah', 'six'),
  rule('सात|saat', 'seven'),
  rule('आठ|aath', 'eight'),
  rule('नौ|nau', 'nine'),
  rule('दस', 'ten'),
  rule('ग्यारह|gyarah', 'eleven'),
  rule('बारह|barah', 'twelve'),
  rule('तेरह|terah', 'thirteen'),
  rule('चौदह|chaudah', 'fourteen'),
  rule('पंद्रह|पन्द्रह|pandrah', 'fifteen'),
  rule('सोलह|solah', 'sixteen'),
  rule('सत्रह|satrah', 'seventeen'),
  rule('अठारह|atharah', 'eighteen'),
  rule('उन्नीस|unnis', 'nineteen'),
  rule('बीस|bees', 'twenty'),
  rule('तीस|tees', 'thirty'),
  rule('चालीस|chalis', 'forty'),
  rule('पचास|pachas', 'fifty'),
  rule('साठ', 'sixty'),
  rule('सत्तर', 'seventy'),
  rule('अस्सी', 'eighty'),
  rule('नब्बे', 'ninety'),
  rule('सौ', 'hundred'),
  rule('प्रतिशत|परसेंट|पर्सेंट|फीसदी|फीसद|pratishat|ಶೇಕಡಾ|ಪರ್ಸೆಂಟ್|சதவீதம்|சதவிகிதம்|శాతం|పర్సెంట్', 'percent'),

  /* ---------- lot positions ---------- */
  rule('स्टॉक नंबर|स्टाक नंबर|स्टॉक|स्टाक|ಸ್ಟಾಕ್|ஸ்டாக்|స్టాక్', 'stock'),
  rule('गाड़ी|गाडी|वाहन|गाड़ियाँ|gaadi|gadi|gaari|vahan|vaahan|ಗಾಡಿ|ವಾಹನ|வாகனம்|வண்டி|వాహనం|బండి', 'vehicle'),
  rule('कार|कारें|kaar|ಕಾರು|ಕಾರ್|கார்|కారు', 'car'),
  rule('नंबर|नम्बर|क्रमांक|संख्या|nambar|ನಂಬರ್|ಸಂಖ್ಯೆ|நம்பர்|எண்|నంబర్|నెంబర్|సంఖ్య', 'number'),
  rule('पंक्ति|पंगति|कतार|रांग|रो|रॉ|रौ|लाइन|ಸಾಲು|ರೋ|வரிசை|ரோ|వరుస|రో', 'row'),
  rule('पोजीशन|पोजिशन|पॉजिशन|स्थान|जगह|स्पॉट|स्लॉट|स्टॉल|ಪೊಸಿಷನ್|ಸ್ಥಾನ|பொசிஷன்|இடம்|పొజిషన్|స్థానం', 'position'),
  rule('पार्क्ड|पार्क|खड़ी|खड़ा|खड़े|खडी|खडा|खडे|रखी|रखा|parked|khadi|khada', 'parked'),
  // letter names (rows A-F) spoken / transcribed in native scripts
  rule('ऐ|ए|ಎ|ஏ|ఎ', 'ay'),
  rule('बी|ಬಿ|பி|బి', 'bee'),
  rule('सी|ಸಿ|சி|సి', 'see'),
  rule('डी|ಡಿ|டி|డి', 'dee'),
  rule('ई|ಇ|இ|ఈ', 'ee'),
  rule('एफ|ऍफ|ಎಫ್|எஃப்|ఎఫ్', 'eff'),

  /* ---------- directions ---------- */
  rule('आगे का|आगे की|आगे के|आगे वाला|आगे वाली|आगे वाले|सामने का|सामने की|सामने के|सामने वाला|सामने वाली|सामने वाले|फ्रंट|आगे|सामने|aage ka|aage ki|aage ke|saamne ka|saamne ki|saamne ke|aage|saamne|samne|समोर|ಮುಂಭಾಗದ|ಮುಂದಿನ|ಫ್ರಂಟ್|முன்பக்க|முன் பக்க|முன்|ஃப்ரண்ட்|ముందు|ఫ్రంట్', 'front'),
  rule('पीछे का|पीछे की|पीछे के|पीछे वाला|पीछे वाली|पीछे वाले|पिछला|पिछली|पिछले|पीछे|रियर|बैक|peeche ka|peeche ki|peeche ke|peeche|pichla|pichli|pichle|pichhla|pichhli|pichhle|मागचा|मागची|मागचे|ಹಿಂಭಾಗದ|ಹಿಂದಿನ|ರಿಯರ್|பின்பக்க|பின்|ரியர்|వెనుక|రియర్', 'rear'),
  rule('बायां|बायाँ|बाएं|बाएँ|बाईं|बाई|बायीं|बांया|बाया|लेफ्ट|baayen|bayen|baaya|baya|baayi|bayi|डावा|डावी|डावे|ಎಡಭಾಗದ|ಎಡ|ಲೆಫ್ಟ್|இடது|லெஃப்ட்|ఎడమ|లెఫ్ట్', 'left'),
  rule('दायां|दायाँ|दाएं|दाएँ|दाईं|दाई|दायीं|दांया|दाया|राइट|daayen|dayen|daaya|daya|daayi|dayi|उजवा|उजवी|उजवे|ಬಲಭಾಗದ|ಬಲ|ರೈಟ್|வலது|ரைட்|కుడి|రైట్', 'right'),
  rule('साइड|सायड', 'side'),

  /* ---------- parts ---------- */
  rule('बंपर|बम्पर|बमपर|ಬಂಪರ್|பம்பர்|బంపర్', 'bumper'),
  rule('टायर|टायरों|टायर्स|टाइर|टायरे|tayar|tayre|ಟೈರ್|ಟಯರ್|டயர்|டையர்|టైర్|టైరు', 'tyre'),
  rule('पहिया|पहिये|पहियों|व्हील|वील|pahiya|pahiye', 'wheel'),
  rule('अलॉय|अलोय', 'alloy'),
  rule('दरवाजा|दरवाजे|डोर|darwaza|darwaze|darwaja|ಬಾಗಿಲು|ಡೋರ್|கதவு|டோர்|తలుపు|డోర్', 'door'),
  rule('विंडशील्ड|विंडशिल्ड|विंडस्क्रीन|विंड स्क्रीन', 'windshield'),
  rule('कांच|काँच|शीशा|शीशे|ग्लास|kaanch|kanch|sheesha', 'glass'),
  rule('बोनट|बोनेट|हुड', 'bonnet'),
  rule('डिक्की|डिग्गी|बूट|dikki|diggy', 'boot'),
  rule('छत|chhat', 'roof'),
  rule('मिरर|आईना|आइना|ओआरवीएम', 'mirror'),
  rule('बैटरी|बेटरी|baitri|ಬ್ಯಾಟರಿ|பேட்டரி|బ్యాటరీ', 'battery'),
  rule('इंजन|इंजिन|ಎಂಜಿನ್|ಇಂಜಿನ್|இன்ஜின்|ఇంజిన్', 'engine'),
  rule('ब्रेक्स|ब्रेकें|ब्रेक पैड|ब्रेक|ಬ್ರೇಕ್|பிரேக்|బ్రేక్', 'brake'),
  rule('क्लच', 'clutch'),
  rule('गियरबॉक्स|गियर बॉक्स|गियर', 'gearbox'),
  rule('सस्पेंशन|सस्पेन्शन', 'suspension'),
  rule('स्टीयरिंग|स्टेयरिंग', 'steering'),
  rule('सीटें|सीटों|सीट', 'seat'),
  rule('डैशबोर्ड|डैश बोर्ड', 'dashboard'),
  rule('पेंट|पेन्ट', 'paint'),
  rule('हॉर्न', 'horn'),
  rule('वाइपर|वाईपर', 'wiper'),
  rule('साइलेंसर|एग्जॉस्ट', 'exhaust'),
  rule('कूलेंट', 'coolant'),
  rule('तेल|ऑयल', 'oil'),
  rule('पेट्रोल', 'petrol'),
  rule('डीजल', 'diesel'),
  rule('ईंधन|फ्यूल', 'fuel'),
  rule('टंकी|टैंक', 'tank'),
  rule('चार्जिंग|चार्ज', 'charge'),
  rule('रिजर्व|रिज़र्व|खाली|khaali|khali', 'reserve'),
  rule('हवा|hawa|ಗಾಳಿ|காற்று|గాలి', 'air'),

  /* ---------- conditions ---------- */
  rule('स्क्रैच|स्क्रेच|खरोंचें|खरोचें|खरोंचे|खरोंच|kharonche|kharonch|kharoch|ಸ್ಕ್ರ್ಯಾಚ್|ಸ್ಕ್ರಾಚ್|ಗೀರುಗಳು|ಗೀರು|ஸ்கிராட்ச்|கீறல்கள்|கீறல்|స్క్రాచ్|గీతలు|గీత|ओरखडे|ओरखडा', 'scratch'),
  rule('डेंट|डेन्ट|पिचका|पिचकी|पिचके|pichka|pichki|ಡೆಂಟ್|ಗುಳಿ|டென்ட்|குழி|డెంట్|సొట్ట', 'dent'),
  rule('क्रैक|क्रेक|दरार|चटका|चटकी|darar', 'cracked'),
  rule('टूटा|टूटी|टूटे|ब्रोकन|toota|tuta|tooti|tuti|तुटलेला|तुटले|तुटली|ಒಡೆದಿದೆ|ಮುರಿದಿದೆ|ಒಡೆದು|ಮುರಿದ|உடைந்துள்ளது|உடைந்தது|உடைந்து|உடைந்த|విరిగింది|పగిలింది|పగిలిన|విరిగిన', 'broken'),
  rule('पंचर|पंक्चर|punchar|puncher|ಪಂಕ್ಚರ್|பஞ்சர்|పంక్చర్', 'puncture'),
  rule('फ्लैट|फ्लेट|ಫ್ಲಾಟ್|ஃப்ளாட்|ఫ్లాట్', 'flat'),
  rule('लीक|रिसाव|रिस रहा|रिस रही|टपक रहा|टपक रही|tapak raha|ris raha|ris rahi|ಸೋರಿಕೆ|கசிவு|లీకేజీ|లీక్', 'leak'),
  rule('जंग|zang|jung', 'rust'),
  rule('गंदा|गंदी|गंदे|धूल|कीचड़|कीचड|ganda|gandi|gande|dhool|keechad|ಕೊಳಕು|அழுக்கு|మురికి', 'dirty'),
  rule('दाग|धब्बा|धब्बे|daag|dhabba|dhabbe', 'stain'),
  rule('फटा|फटी|फटे|phata|phati|phate|fata|fati', 'torn'),
  rule('गायब|gayab|gaayab', 'missing'),
  rule('कमजोर|kamzor|kamjor', 'weak'),
  rule('घिसा|घिसी|घिसे|ghisa|ghisi|ghise', 'worn'),
  rule('आवाज|शोर|awaaz|awaz|shor', 'noise'),
  rule('चकनाचूर', 'shattered'),
  rule('बड़ी|बड़ा|बड़े|बडी|बडा|बडे|गहरी|गहरा|gehri|gehra|badi|bada|bade', 'big'),
  rule('डेड', 'dead'),
  rule('तुरंत|जल्दी|फौरन|अर्जेंट|turant|jaldi|fauran', 'urgent'),
  rule('खतरनाक|असुरक्षित|khatarnak', 'dangerous'),
  rule('चेक करो|चेक करें|चेक कर लो|देख लो|देखो|check karo|dekh lo|dekho', 'check'),
  rule('इंस्पेक्शन|इन्स्पेक्शन|इंस्पेक्ट|निरीक्षण|जांच|जाँच|तपासणी|inspekshan|janch|jaanch|ಇನ್ಸ್ಪೆಕ್ಷನ್|ತಪಾಸಣೆ|இன்ஸ்பெக்ஷன்|ஆய்வு|ఇన్స్పెక్షన్|తనిఖీ', 'inspection'),
  rule('सर्विसिंग|सर्विस सेंटर|सर्विस|सर्वीस|ಸರ್ವಿಸ್|ಸರ್ವೀಸ್|சர்வீஸ்|సర్వీస్', 'service'),
  rule('मरम्मत|रिपेयरिंग|रिपेयर|marammat', 'repair'),
  rule('वर्कशॉप|वर्क शॉप|मैकेनिक', 'workshop'),
  rule('कम है|कम|kam|कमी|ಕಡಿಮೆಯಾಗಿದೆ|ಕಡಿಮೆ|குறைவாக உள்ளது|குறைவாக|குறைவு|తక్కువ', 'is low'),
  rule('लेकिन|मगर|परंतु|lekin|magar', 'but'),
  rule('और|aur|एवं|तथा|ಮತ್ತು|மற்றும்|మరియు', 'and'),
  rule('भी|bhi', 'also'),

  /* ---------- grammar glue ---------- */
  rule('में|मे|mein|meyn|मध्ये|ರಲ್ಲಿ|இல்|లో', 'in'),
  rule('पर|पे|par|pe|वर', 'at'),
  rule('है|हैं|हूँ|हूं|था|थी|hai|hain|tha|thi|आहे|ಇದೆ|ಆಗಿದೆ|உள்ளது|இருக்கிறது|இருக்கு|ఉంది|ఉన్నది', 'is'),
  rule('का|की|के|को|ने|से|ka|ki|ke', ''),
];

// Hindi/Marathi word order puts the verb last; the English patterns expect "send for inspection".
const REORDER = [
  [/\binspection\b(?:\s+(?:for|to|in|at))?\s+send\b/gi, 'send for inspection'],
  [/\b(?:service|workshop|repair)\b(?:\s+(?:for|to|in|at))?\s+send\b/gi, 'send to service'],
  [/\b(inspection|service|repair|workshop)\s+needs\b/gi, 'needs $1'],
];

/** True when the text contains anything outside Latin / ASCII punctuation, or a Hinglish marker. */
const NON_LATIN = /[^\u0000-\u024f\u2000-\u206f]/;
const HINGLISH = /\b(hai|hain|gaadi|gadi|vahan|mein|bhejo|bhej|kharonch|pichka|toota|ke liye|aage|peeche|saamne|baayen|daayen|darwaza|ek|paanch|saat|aath|nau)\b/i;

/**
 * Converts a transcript in any supported language to English tokens.
 * Plain English input is returned unchanged, so English behaviour is never affected.
 */
export function toEnglishTokens(raw) {
  let t = String(raw || '');
  t = nativeDigitsToAscii(fold(t));
  if (!NON_LATIN.test(t) && !HINGLISH.test(t)) return t;
  t = t.replace(/[।॥]/g, '. ');
  for (const [re, rep] of RULES) t = t.replace(re, rep);
  for (const [re, rep] of REORDER) t = t.replace(re, rep);
  return t.replace(/\s+([,.;!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
