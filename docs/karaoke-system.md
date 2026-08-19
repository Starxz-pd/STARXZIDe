# Karaoke Subtitle System - Documentation

## Overview

The Karaoke Subtitle System provides word-by-word highlighting for ASS/SSA subtitle files that contain karaoke timing tags (`\k`, `\K`, `\ko`). This feature enhances the viewing experience for language learning, music videos, and accessibility.

## Architecture

The karaoke system is now **fully integrated** into the existing Trvzst Player architecture:

1. **Parser Enhancement** (`unified-subtitle-parser.js`)
   - Extracts karaoke timing information from ASS/SSA files
   - Embeds karaoke metadata as JSON in VTT comments
   - Calculates fragment timing in seconds

2. **State Management** (`player-core.js`)
   - Stores karaoke cues in `PlayerState._karaokeCues`
   - Manages karaoke enable/disable state
   - Provides `getKaraokeHTML()` method for rendering

3. **Unified Rendering** (`player-controls.js`)
   - Uses existing 100ms subtitle polling interval
   - Checks for karaoke in `renderCustomSubtitles()`
   - Respects subtitle offset and YouTube mode
   - No separate interval or conflict

4. **CSS Styling** (`trvzst-style.css`)
   - Karaoke fragment styling
   - Active state highlighting
   - Performance optimizations

## Features

- **Automatic Detection**: Automatically detects karaoke tags in ASS/SSA subtitle files
- **Word-by-Word Highlighting**: Highlights each word/syllable as it's spoken
- **User Toggle**: Users can enable/disable karaoke mode via settings
- **Offset Support**: Respects subtitle synchronization offset
- **YouTube Compatibility**: Automatically disabled in YouTube mode
- **Performance Optimized**: Uses existing subtitle polling (no extra intervals)
- **Accessibility**: Uses both color and font-weight for colorblind users

## Supported Formats

### ASS/SSA Karaoke Tags

The system supports the following karaoke timing tags:

- `\kXX` - Fill karaoke (XX in centiseconds)
- `\KXX` - Fill karaoke (XX in deciseconds) 
- `\koXX` - Outline karaoke (XX in centiseconds)

Example ASS line with karaoke:
```
Dialogue: 0,0:00:05.00,0:00:10.00,Default,,0,0,0,,{\k25}Hello {\k30}world {\k20}!
```

## Implementation Details

### Data Flow

```
ASS File → Parser (extracts \k tags) → VTT with embedded JSON → 
PlayerState._karaokeCues → renderCustomSubtitles (100ms polling) → 
getKaraokeHTML() → Visual Highlighting
```

### Metadata Format

Karaoke information is embedded in VTT comments as JSON:

```html
<!-- KARAOKE:[{"text":"Hello","start":0,"duration":0.25,"type":"fill"},
              {"text":"world","start":0.25,"duration":0.30,"type":"fill"},
              {"text":"!","start":0.55,"duration":0.20,"type":"fill"}] -->
```

### Integration Points

1. **Subtitle Loading** (`_fetchAndParseSubtitle`)
   - Detects karaoke tags in ASS files
   - Extracts karaoke cues after VTT parsing
   - Stores in `PlayerState._karaokeCues`

2. **Subtitle Rendering** (`renderCustomSubtitles`)
   - Checks if karaoke is enabled and available
   - Skips karaoke in YouTube mode
   - Calls `PlayerState.getKaraokeHTML()` for active cue
   - Falls back to normal rendering if no karaoke

3. **User Settings** (Settings Modal)
   - Toggle in Settings → Subtitles panel
   - Calls `PlayerState.enableKaraoke()`
   - Persists preference in localStorage

## User Interface

### Settings Panel

Users can control karaoke mode in the Settings → Subtitles panel:

- **Toggle**: "Resaltado de palabras (karaoke)" checkbox
- **Default**: Enabled if karaoke tags are detected
- **Storage**: Saved in `localStorage` as `sz_karaoke_enabled`

### Visual Feedback

- **Normal state**: White text with normal weight
- **Active state**: Bold text with accent color and glow effect
- **Progress bar**: Optional underline that grows with each word

## Usage Examples

### Creating Karaoke Subtitles

To create karaoke subtitles, use tools like:

1. **Aegisub** (recommended)
   - Open Aegisub
   - Load your video
   - Create timing for each word/syllable
   - Use karaoke tags: `{\kXX}word`
   - Export as ASS format

2. **Format Example**
```
[Script Info]
Title: Karaoke Example
ScriptType: v4.00+

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, ...
Style: Default,Arial,20,&H00FFFFFF,...

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:05.00,Default,,0,0,0,,{\k25}Hello {\k30}world {\k20}!
```

### Testing

To test the karaoke system:

1. Load a video with ASS karaoke subtitles
2. Enable karaoke in Settings → Subtitles
3. Play the video and observe word-by-word highlighting
4. Test offset adjustment (karaoke respects sync offset)
5. Test YouTube mode (karaoke should be disabled)

## Performance Considerations

- **Unified Interval**: Uses existing 100ms subtitle polling (no extra CPU)
- **DOM Updates**: Only when content changes to minimize reflows
- **Memory**: Karaoke cues stored in memory for active subtitle track
- **Reduced Motion**: Respects `prefers-reduced-motion` for accessibility

## Browser Compatibility

- **Modern Browsers**: Full support (Chrome, Firefox, Safari, Edge)
- **Mobile**: Optimized for touch devices
- **Accessibility**: ARIA labels and keyboard navigation support

## Troubleshooting

### Karaoke not working

1. Check if subtitle file contains `\k` tags
2. Verify karaoke is enabled in settings
3. Check browser console for errors
4. Ensure subtitle file is ASS/SSA format
5. Verify not in YouTube mode

### Highlighting out of sync

1. Check subtitle timing in source file
2. Verify video playback speed is 1.0x
3. Check subtitle offset settings
4. Ensure karaoke metadata is properly parsed

### Performance issues

1. Karaoke uses existing polling (no extra overhead)
2. Reduce subtitle complexity if needed
3. Disable karaoke for low-end devices
4. Check browser hardware acceleration

## Future Enhancements

- **Syllable-level highlighting**: Support for \k tags per syllable
- **Custom colors**: User-selectable highlight colors
- **Progress bar**: Visual progress indicator
- **Export**: Export karaoke timing to other formats
- **Preview**: Preview karaoke timing in editor

## API Reference

### PlayerState Methods

```javascript
// Enable/disable karaoke
PlayerState.enableKaraoke(true/false);

// Check if karaoke is enabled
PlayerState.isKaraokeEnabled(); // returns boolean

// Set karaoke cues from parsed data
PlayerState.setKaraokeCues(cuesArray);

// Get karaoke HTML for current time
PlayerState.getKaraokeHTML(currentTime, offset); // returns HTML string or null
```

### Parser Methods

```javascript
// Extract karaoke info from ASS text
const karaokeInfo = parser._extractKaraokeInfo(assText);

// Returns: {
//   hasKaraoke: boolean,
//   fragments: Array<{text, start, duration, type}>,
//   totalDuration: number
// }
```

## Architecture Benefits

The unified architecture provides:

1. **No Conflicts**: Single rendering loop prevents subtitle conflicts
2. **Performance**: No extra intervals or CPU overhead
3. **Integration**: Respects offset, YouTube mode, and other settings
4. **Maintainability**: All karaoke logic in core player files
5. **Consistency**: Same timing and behavior as normal subtitles

## Credits

- Developed for Trvzst Player
- Based on ASS/SSA karaoke specification
- Inspired by VLC and MPC-HC karaoke implementations
- Refactored for unified architecture (2025)