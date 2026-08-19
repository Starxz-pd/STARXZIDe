// js/unified-subtitle-parser.js
// Unified parser that supports SRT, ASS/SSA, VTT, TTML and other common formats.
// Returns an array of cue objects: {start: seconds, end: seconds, text: string}

export class UnifiedSubtitleParser {
  /**
   * Parse a subtitle file from a URL.
   * @param {string} url URL of the subtitle file.
   * @param {string} format Expected format: 'srt', 'ass', 'ssa', 'vtt', 'ttml', etc.
   * @returns {Promise<Array<{start:number, end:number, text:string}>>}
   */
  async parse(url, format) {
    const response = await fetch(url, { mode: 'cors', cache: 'default' });
    if (!response.ok) {
      console.warn(`Subtitle fetch error ${response.status}: ${url}`);
      return [];
    }
    const rawText = await response.text();
    let vttText = rawText;
    // Convert based on detected or supplied format.
    if (format === 'ttml' || rawText.trim().startsWith('<?xml') || rawText.includes('<tt')) {
      vttText = this._convertTTMLtoVTT(rawText);
    } else if (format === 'ass' || format === 'ssa' || url.toLowerCase().endsWith('.ass') || url.toLowerCase().endsWith('.ssa')) {
      vttText = this._convertAssToVTT(rawText);
    } // else assume VTT (or SRT – we convert later).
    // If original was SRT, we first convert to VTT format.
    if (format === 'srt' || this._looksLikeSRT(rawText)) {
      vttText = this._convertSRTtoVTT(rawText);
    }
    // Parse VTT string into cues.
    return this._parseVTTString(vttText);
  }

  _looksLikeSRT(text) {
    // Simple heuristic: lines with --&gt; and timestamps without "WEBVTT"
    return /\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(text) && !text.includes('WEBVTT');
  }

  _convertSRTtoVTT(srt) {
    // Very lightweight conversion: replace commas in timestamps with dots and add header.
    const header = 'WEBVTT\n\n';
    const body = srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
    return header + body;
  }

  _convertTTMLtoVTT(ttml) {
    let vtt = 'WEBVTT\n\n';
    const parser = new DOMParser();
    const doc = parser.parseFromString(ttml, 'application/xml');
    const pEls = doc.querySelectorAll('p');
    pEls.forEach(p => {
      const begin = p.getAttribute('begin') || '';
      const end = p.getAttribute('end') || '';
      if (!begin || !end) return;
      const start = this._parseTTMLTime(begin);
      const stop = this._parseTTMLTime(end);
      const text = p.textContent.trim();
      if (text) {
        vtt += `${this._secToVTTTime(start)} --> ${this._secToVTTTime(stop)}\n${text}\n\n`;
      }
    });
    return vtt;
  }

  _parseTTMLTime(str) {
    // Supports hh:mm:ss.mmm or mm:ss.mmm
    const m = str.match(/(\d{2}):(\d{2}):(\d{2})[.:](\d{3})/);
    if (m) {
      return parseInt(m[1]) * 3600 + parseInt(m[2]) * 60 + parseInt(m[3]) + parseInt(m[4]) / 1000;
    }
    // fallback mm:ss.mmm
    const n = str.match(/(\d{2}):(\d{2})[.:](\d{3})/);
    if (n) {
      return parseInt(n[1]) * 60 + parseInt(n[2]) + parseInt(n[3]) / 1000;
    }
    return 0;
  }

  _secToVTTTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.round((sec % 1) * 1000);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
  }

  _convertAssToVTT(ass) {
    // Enhanced conversion: keep dialogue lines, map timestamps, preserve karaoke info
    let vtt = 'WEBVTT\n\n';
    const lines = ass.replace(/^\uFEFF/, '').split(/\r?\n/);
    let counter = 1;
    for (const line of lines) {
      if (line.startsWith('Dialogue:')) {
        const parts = line.split(',');
        if (parts.length >= 10) {
          const start = parts[1].trim();
          const end = parts[2].trim();
          const rawText = parts.slice(9).join(',');
          
          // Extract karaoke information
          const karaokeInfo = this._extractKaraokeInfo(rawText);
          
          // Clean text for display (remove ASS tags)
          const cleanText = rawText.replace(/\\\\N/g, '\n').replace(/\\{[^}]*\\}/g, '');
          
          // Build final text with karaoke metadata if present
          let finalText = cleanText;
          if (karaokeInfo.hasKaraoke) {
            // Embed karaoke metadata as JSON comment
            finalText = `${cleanText}\n<!-- KARAOKE:${JSON.stringify(karaokeInfo.fragments)} -->`;
          }
          
          vtt += `${counter}\n${start} --> ${end}\n${finalText}\n\n`;
          counter++;
        }
      }
    }
    return vtt;
  }

  _extractKaraokeInfo(text) {
    // Detect karaoke tags: {\kXX}, {\KXX}, {\koXX}
    const karaokeRegex = /\{\\([kK][o]?)(\d+)\}/g;
    const fragments = [];
    let match;
    let lastIndex = 0;
    let currentTime = 0;
    let hasKaraoke = false;

    while ((match = karaokeRegex.exec(text)) !== null) {
      hasKaraoke = true;
      const tag = match[0];
      const type = match[1]; // k, K, or ko
      const duration = parseInt(match[2]); // centiseconds (k) or deciseconds (K)
      
      // Extract text before this tag
      const textBefore = text.substring(lastIndex, match.index);
      if (textBefore) {
        fragments.push({
          text: textBefore,
          start: currentTime,
          duration: 0,
          type: 'static'
        });
      }
      
      // Calculate duration in seconds
      let durationSec;
      if (type === 'K') {
        durationSec = duration / 10; // deciseconds to seconds
      } else {
        durationSec = duration / 100; // centiseconds to seconds
      }
      
      // Add fragment for the karaoke timing
      fragments.push({
        text: '', // Text will be assigned after processing
        start: currentTime,
        duration: durationSec,
        type: type === 'ko' ? 'outline' : 'fill'
      });
      
      currentTime += durationSec;
      lastIndex = match.index + tag.length;
    }
    
    // Add remaining text
    if (lastIndex < text.length) {
      const textAfter = text.substring(lastIndex);
      if (textAfter) {
        fragments.push({
          text: textAfter,
          start: currentTime,
          duration: 0,
          type: 'static'
        });
      }
    }
    
    // Assign text to karaoke fragments from static fragments
    let staticIndex = 0;
    for (let i = 0; i < fragments.length; i++) {
      if (fragments[i].type === 'static' && fragments[i].text) {
        // Find next karaoke fragment and assign text
        for (let j = i + 1; j < fragments.length; j++) {
          if (fragments[j].type !== 'static' && !fragments[j].text) {
            fragments[j].text = fragments[i].text;
            fragments[i].text = '';
            break;
          }
        }
      }
    }
    
    // Remove empty static fragments and filter only meaningful fragments
    const filteredFragments = fragments.filter(f => f.text || f.duration > 0);
    
    return {
      hasKaraoke,
      fragments: filteredFragments,
      totalDuration: currentTime
    };
  }

  _parseVTTString(vtt) {
    const cues = [];
    const lines = vtt.split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      // Skip header and empty lines.
      if (!line || line === 'WEBVTT') { i++; continue; }
      // Timestamp line.
      const tsMatch = line.match(/^(\d{2}:\d{2}:\d{2}[.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[.,]\d{3})/);
      if (tsMatch) {
        const start = this._parseTimestamp(tsMatch[1]);
        const end = this._parseTimestamp(tsMatch[2]);
        i++;
        const textLines = [];
        while (i < lines.length && lines[i].trim() !== '') {
          textLines.push(lines[i]);
          i++;
        }
        const text = textLines.join('\n');
        cues.push({ start, end, text });
      } else {
        i++;
      }
    }
    return cues;
  }

  _parseTimestamp(ts) {
    // Accept both , and . as millisecond separator.
    const parts = ts.replace(',', '.').split(/[:.]/);
    const [h, m, s, ms] = parts.map(p => parseInt(p, 10));
    return h * 3600 + m * 60 + s + (ms || 0) / 1000;
  }
}
