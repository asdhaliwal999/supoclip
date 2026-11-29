"""Hinglish transliteration for Hindi transcripts and captions.

Uses neural Romanization with an offline phonetic fallback to produce
natural, colloquial Hinglish (Latin alphabet) for Indian social media videos.
"""

import json
import logging
import re
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# In-memory cache to avoid redundant calls for identical text
_XLIT_CACHE: Dict[str, str] = {}

COMMON_WORDS = {
    'भाई': 'bhai', 'भईया': 'bhaiya', 'यार': 'yaar', 'दोस्त': 'dost',
    'मेरी': 'meri', 'मेरा': 'mera', 'मेरे': 'mere', 'मुझसे': 'mujhse', 'मुझे': 'mujhe', 'मुझको': 'mujhko', 'मैं': 'main',
    'तेरी': 'teri', 'तेरा': 'tera', 'तेरे': 'tere', 'तुझसे': 'tujhse', 'तुझे': 'tujhe', 'तुझको': 'tujhko', 'तू': 'tu',
    'गाड़ी': 'gaadi', 'गाड़ी': 'gaadi', 'गाडी': 'gaadi',
    'वो': 'wo', 'वह': 'woh', 'वे': 'woh', 'उसका': 'uska', 'उसकी': 'uski', 'उसके': 'uske', 'उसे': 'use', 'उसने': 'usne',
    'ये': 'ye', 'यह': 'yeh', 'इसका': 'iska', 'इसकी': 'iski', 'इसके': 'iske', 'इसे': 'ise', 'इसने': 'isne', 'इस': 'is',
    'ले': 'le', 'लिया': 'liya', 'लिए': 'liye', 'ली': 'lee',
    'गया': 'gaya', 'गए': 'gaye', 'गई': 'gayi',
    'वहाँ': 'wahan', 'वहा': 'wahan', 'यहाँ': 'yahan', 'यहा': 'yahan', 'कहाँ': 'kahan', 'कहा': 'kahan', 'जहाँ': 'jahan',
    'छुट': 'chhut', 'छूट': 'chhoot', 'छोड़': 'chhod', 'छोड़': 'chhod', 'छोड़ो': 'chhodo',
    'मतलब': 'matlab', 'असली': 'asli', 'नकली': 'nakli',
    'है': 'hai', 'हैं': 'hain', 'हो': 'ho', 'हूँ': 'hoon', 'हूं': 'hoon',
    'था': 'tha', 'थी': 'thi', 'थे': 'the',
    'हम': 'hum', 'हमारा': 'hamara', 'हमारी': 'hamari', 'हमारे': 'hamare', 'हमें': 'humein',
    'तुम': 'tum', 'तुम्हारा': 'tumhara', 'तुम्हारी': 'tumhari', 'तुम्हारे': 'tumhare', 'तुम्हें': 'tumhein',
    'आप': 'aap', 'आपका': 'aapka', 'आपकी': 'aapki', 'आपके': 'aapke', 'आपको': 'aapko',
    'नहीं': 'nahi', 'नही': 'nahi', 'ना': 'na',
    'क्या': 'kya', 'क्यों': 'kyun', 'क्युं': 'kyun', 'क्यूं': 'kyun', 'कैसे': 'kaise', 'कैसा': 'kaisa', 'कैसी': 'kaisi',
    'कब': 'kab', 'जब': 'jab', 'तब': 'tab', 'अब': 'ab', 'सब': 'sab',
    'कर': 'kar', 'करना': 'karna', 'करो': 'karo', 'करेगा': 'karega', 'करेगी': 'karegi', 'करेंगे': 'karenge',
    'रहा': 'raha', 'रहे': 'rahe', 'रही': 'rahi',
    'जा': 'ja', 'जाना': 'jaana', 'जाओ': 'jaao', 'जायेंगे': 'jaayenge', 'जाएंगे': 'jaayenge',
    'आ': 'aa', 'आना': 'aana', 'आओ': 'aao', 'आया': 'aaya', 'आए': 'aaye', 'आई': 'aayi',
    'बहुत': 'bahut', 'ज्यादा': 'zyada', 'कम': 'kam', 'थोड़ा': 'thoda', 'थोड़ी': 'thodi',
    'अच्छा': 'achha', 'अच्छी': 'achhi', 'अच्छे': 'achhe',
    'यकीन': 'yakeen', 'सोच': 'soch', 'सोचा': 'socha', 'सोचो': 'socho',
    'देख': 'dekh', 'देखा': 'dekha', 'देखो': 'dekho', 'देखना': 'dekhna',
    'बात': 'baat', 'बातें': 'baatein', 'काम': 'kaam', 'नाम': 'naam',
    'लोग': 'log', 'लोगों': 'logon', 'दिन': 'din', 'रात': 'raat', 'घर': 'ghar',
    'पैसा': 'paisa', 'पैसे': 'paise', 'गाना': 'gaana', 'गाने': 'gaane',
    'खेल': 'khel', 'खेला': 'khela', 'खेलो': 'khelo', 'खेलना': 'khelna',
    'सकते': 'sakte', 'सकता': 'sakta', 'सकती': 'sakti',
    'लाइफ': 'life', 'गेम': 'game', 'टाइम': 'time', 'स्ट्रीम': 'stream',
    'सेकंड': 'second', 'सेकेंड': 'second', 'मिनट': 'minute',
    'पहुंच': 'pahunch', 'पहुंचे': 'pahunche', 'पहुंचा': 'pahuncha',
    'मजा': 'maza', 'मज़ा': 'maza', 'मजे': 'maze', 'मज़े': 'maze',
    'मस्त': 'mast', 'क्रेजी': 'crazy', 'बढ़िया': 'badhiya', 'बढ़िया': 'badhiya',
    'बोल': 'bol', 'बोला': 'bola', 'बोलो': 'bolo', 'बोलना': 'bolna',
    'सुन': 'sun', 'सुना': 'suna', 'सुनो': 'suno', 'सुनना': 'sunna',
    'बता': 'bata', 'बताया': 'bataya', 'बताओ': 'batao', 'बताना': 'batana',
    'समझ': 'samajh', 'समझा': 'samjha', 'समझे': 'samjhe', 'समझना': 'samajhna',
    'वापस': 'wapas', 'वापिस': 'wapas',
    'मालूम': 'maloom', 'पता': 'pata', 'याद': 'yaad',
    'सही': 'sahi', 'गलत': 'galat', 'सच': 'sach', 'झूठ': 'jhooth',
    'पहले': 'pehle', 'पहला': 'pehla', 'पहली': 'pehli', 'बाद': 'baad',
    'साथ': 'saath', 'पास': 'paas', 'दूर': 'door',
    'ऊपर': 'oopar', 'नीचे': 'neeche', 'अंदर': 'andar', 'बाहर': 'baahar',
    'सिर्फ': 'sirf', 'बस': 'bas', 'भी': 'bhi', 'तो': 'toh', 'पर': 'par',
    'और': 'aur', 'या': 'ya', 'लेकिन': 'lekin', 'मगर': 'magar',
    'क्योंकि': 'kyunki', 'इसलिए': 'isliye',
    'आज': 'aaj', 'कल': 'kal', 'चल': 'chal', 'चलो': 'chalo',
    'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'चार': 'chaar', 'पाँच': 'paanch', 'पांच': 'paanch',
    'छह': 'chhah', 'सात': 'saat', 'आठ': 'aath', 'नौ': 'nau', 'दस': 'das',
}

CONSONANTS = {
    'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
    'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
    'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
    'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
    'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm',
    'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
    'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
    'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
    'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
    'ज्ञ': 'gya', 'क्ष': 'ksh', 'त्र': 'tr', 'श्र': 'shr',
}

VOWELS_INDEP = {
    'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
    'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au',
}

MATRAS = {
    'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo',
    'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
    'ॉ': 'o', 'ॅ': 'e',
}

def _offline_transliterate_token(token: str) -> str:
    """Fast rule-based transliterator for fallback."""
    if not token or not any('\u0900' <= c <= '\u097f' for c in token):
        return token

    prefix_match = re.match(r'^([^\u0900-\u097f\w]*)([\u0900-\u097f]+)([^\u0900-\u097f\w]*)$', token)
    if prefix_match:
        lead, core, trail = prefix_match.groups()
        if core in COMMON_WORDS:
            return f"{lead}{COMMON_WORDS[core]}{trail}"
    elif token in COMMON_WORDS:
        return COMMON_WORDS[token]

    chars = list(token)
    n = len(chars)
    out = []
    i = 0
    while i < n:
        c = chars[i]
        if i + 1 < n and chars[i + 1] == '़':
            c = c + '़'
            i += 1

        if c in CONSONANTS:
            base = CONSONANTS[c]
            if i + 1 < n:
                nxt = chars[i + 1]
                if nxt == '्':
                    out.append(base)
                    i += 2
                    continue
                elif nxt in MATRAS:
                    out.append(base + MATRAS[nxt])
                    i += 2
                    continue
            if i + 1 >= n or not ('\u0900' <= chars[i + 1] <= '\u097f'):
                out.append(base)
            else:
                out.append(base + 'a')
        elif c in VOWELS_INDEP:
            out.append(VOWELS_INDEP[c])
        elif c in MATRAS:
            out.append(MATRAS[c])
        elif c in ('ं', 'ँ'):
            out.append('n')
        elif c == 'ः':
            out.append('h')
        elif c == '्':
            pass
        elif c in ('।', '॥'):
            out.append('.')
        else:
            out.append(c)
        i += 1

    res = ''.join(out)
    res = re.sub(r'ee\b', 'i', res)
    res = re.sub(r'oo\b', 'u', res)
    res = re.sub(r'aa\b', 'a', res)
    res = re.sub(r'aan\b', 'an', res)
    return res

def _google_romanize(text: str) -> Optional[str]:
    """Call neural Romanization service for colloquial conversational Hinglish."""
    if not text or not any('\u0900' <= c <= '\u097f' for c in text):
        return text

    encoded = urllib.parse.quote(text)
    url = f'https://translate.googleapis.com/translate_a/single?client=gtx&sl=hi&tl=en&dt=t&dt=rm&q={encoded}'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            parts = data[0] if data and isinstance(data, list) and len(data) > 0 else []
            for part in reversed(parts):
                if len(part) >= 4 and part[3] and isinstance(part[3], str):
                    return part[3]
                elif len(part) >= 3 and part[2] and isinstance(part[2], str):
                    return part[2]
            lines = []
            for part in parts:
                if len(part) >= 4 and part[3]:
                    lines.append(part[3])
                elif len(part) >= 3 and part[2]:
                    lines.append(part[2])
            if lines:
                return " ".join(lines)
            return None
    except Exception as exc:
        logger.debug("Google Romanization request skipped: %s", exc)
        return None

def _ai_transliterate(text: str) -> Optional[str]:
    """Call LLM as an AI fallback for transliteration."""
    import os
    try:
        from google import genai
        api_key = os.environ.get("GOOGLE_API_KEY")
        if not api_key:
            return None
        client = genai.Client(api_key=api_key)
        prompt = (
            "Transliterate this Hindi text to natural conversational Hinglish (Latin alphabet).\n"
            "Rules:\n"
            "- Keep English words in English (e.g. GTA, mission, chapter, stream, car).\n"
            "- Transliterate Hindi phonetically into colloquial Roman script (e.g. 'meri gadi le gaya', NOT 'he took my car').\n"
            "- Return ONLY the transliterated text, nothing else.\n\n"
            f"Text:\n{text}"
        )
        for model in ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview"]:
            try:
                resp = client.models.generate_content(model=model, contents=prompt)
                if resp.text:
                    return resp.text.strip().strip('"').strip("'")
            except Exception:
                continue
    except Exception as exc:
        logger.debug("AI transliteration fallback failed: %s", exc)
    return None

def devanagari_to_hinglish(text: str) -> str:
    """Convert text with Devanagari Hindi into natural conversational Hinglish."""
    if not text or not any('\u0900' <= c <= '\u097f' for c in text):
        return text

    if text in _XLIT_CACHE:
        return _XLIT_CACHE[text]

    # 1. Try neural Romanization first (prebuilt neural model, free, fast, conversational)
    result = _google_romanize(text)

    # 2. Try AI (LLM) if neural Romanization returned nothing
    if not result:
        result = _ai_transliterate(text)

    # 3. Fallback to offline rule-based transliterator
    if not result:
        tokens = re.split(r'(\s+)', text)
        result = ''.join(_offline_transliterate_token(t) if not t.isspace() else t for t in tokens)

    _XLIT_CACHE[text] = result
    return result

def transliterate_word_record(word: Dict[str, Any]) -> Dict[str, Any]:
    """Transliterate a single timed word dict."""
    updated = dict(word)
    raw_text = str(word.get("text", ""))
    if any('\u0900' <= c <= '\u097f' for c in raw_text):
        updated["text"] = devanagari_to_hinglish(raw_text)
    return updated

def transliterate_words(words: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Transliterate word dictionaries while preserving exact timestamps and 1:1 word mapping."""
    if not words:
        return words

    devanagari_indices = [
        i for i, w in enumerate(words)
        if any('\u0900' <= c <= '\u097f' for c in str(w.get("text", "")))
    ]
    if not devanagari_indices:
        return words

    # Transliterate in batch chunks to preserve word order and maximize speed
    results = [dict(w) for w in words]
    batch_size = 50
    for chunk_start in range(0, len(words), batch_size):
        chunk = words[chunk_start:chunk_start + batch_size]
        chunk_texts = [str(w.get("text", "")) for w in chunk]
        if not any(any('\u0900' <= c <= '\u097f' for c in t) for t in chunk_texts):
            continue

        joined = " ".join(chunk_texts)
        xlit_joined = devanagari_to_hinglish(joined)
        split_xlit = xlit_joined.split()
        if len(split_xlit) == len(chunk_texts):
            for i, xlit_text in enumerate(split_xlit):
                results[chunk_start + i]["text"] = xlit_text
        else:
            # Word count mismatch on punctuation: fallback per-word
            for i, raw_word in enumerate(chunk):
                raw_text = str(raw_word.get("text", ""))
                if any('\u0900' <= c <= '\u097f' for c in raw_text):
                    results[chunk_start + i]["text"] = devanagari_to_hinglish(raw_text)

    return results

def transliterate_transcript_data(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Transliterate full transcript data payload (words, utterances, text)."""
    if not payload:
        return payload

    data = dict(payload)
    if data.get("words"):
        data["words"] = transliterate_words(data["words"])

    if data.get("utterances"):
        new_utterances = []
        for utt in data["utterances"]:
            u = dict(utt)
            if u.get("text"):
                u["text"] = devanagari_to_hinglish(u["text"])
            if u.get("words"):
                u["words"] = transliterate_words(u["words"])
            new_utterances.append(u)
        data["utterances"] = new_utterances

    if data.get("text"):
        data["text"] = devanagari_to_hinglish(data["text"])

    return data
