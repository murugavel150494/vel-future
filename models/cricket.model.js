
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffmpeg = require('fluent-ffmpeg');
const { GoogleGenAI } = require('@google/genai');
const Parser = require('rss-parser');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const axios = require('axios');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const parser = new Parser({
  timeout: 20000,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CricketNewsBot/1.0)' }
});

class CricketModel {
  static getFormattedDateIdentifiers() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');

    return {
      folderDate: `${dd}${mm}${yyyy}`,
      filename: `Cricket-news-${dd}-${mm}-${yyyy}-${hh}-${min}-${ss}.mp4`
    };
  }

  static async fetchTodayCricketNews(targetDir) {
    const queries = [
      'cricket when:1d',
      'India cricket when:1d',
      'international cricket when:1d',
      'IPL cricket when:1d',
      'women cricket when:1d'
    ];

    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const collected = [];
    const seen = new Set();

    for (const query of queries) {
      const feedUrl =
        'https://news.google.com/rss/search?q=' +
        encodeURIComponent(query) +
        '&hl=en-IN&gl=IN&ceid=IN:en';

      try {
        const feed = await parser.parseURL(feedUrl);

        for (const item of (feed.items || [])) {
          const published = item.isoDate || item.pubDate;
          const publishedMs = published ? new Date(published).getTime() : NaN;
          const title = String(item.title || '').trim();
          const link = item.link || item.guid || '';

          if (!title || !link || !Number.isFinite(publishedMs) || publishedMs < cutoff) {
            continue;
          }

          const key = title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (seen.has(key)) continue;
          seen.add(key);

          collected.push({
            articleId: collected.length + 1,
            title,
            sourceUrl: link,
            publishedAt: new Date(publishedMs).toISOString(),
            rssImageUrl: null,
            content: String(item.contentSnippet || item.content || '')
              .replace(/<[^>]*>/g, ' ')
              .slice(0, 1200)
          });
        }
      } catch (error) {
        console.warn(`[Cricket RSS] Feed failed for "${query}": ${error.message}`);
      }
    }

    collected.sort((a, b) =>
      new Date(b.publishedAt) - new Date(a.publishedAt)
    );

    const articles = collected.slice(0, 25);

    console.log(`[Cricket RSS] Articles found in last 24 hours: ${articles.length}`);

    if (!articles.length) {
      throw new Error('No cricket news found in the last 24 hours from RSS feeds.');
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw new Error('GEMINI_API_KEY is missing');

    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

    const prompt = `
You are a professional cricket news editor for a Tamil YouTube channel.

Create 5 to 7 UNIQUE slides using ONLY supplied articles.
Do not invent facts, scores, quotes, injuries or outcomes.
Write natural spoken Tamil, not formal textbook Tamil.

Each slide:
- articleId: exact numeric articleId from input
- headerText: concise Tamil headline
- descPoints: 2 or 3 short Tamil points
- englishDescription: concise English paragraph

Return ONLY valid JSON:
{
  "slides": [
    {
      "articleId": 1,
      "headerText": "தமிழ் தலைப்பு",
      "descPoints": ["செய்தி விவரம் 1", "செய்தி விவரம் 2"],
      "englishDescription": "English summary"
    }
  ]
}

Articles:
${JSON.stringify(articles.map(({ articleId, title, publishedAt, content }) => ({
  articleId, title, publishedAt, content
})))}
`;

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
      config: { responseMimeType: 'application/json' }
    });

    const responseText = String(response.text || '').trim();
    console.log('[Cricket Gemini] Raw response:', responseText.slice(0, 2500));

    const clean = responseText
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/i, '')
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(clean);
    } catch {
      throw new Error(`Gemini returned invalid JSON: ${responseText.slice(0, 500)}`);
    }

    const articleById = new Map(
      articles.map(article => [article.articleId, article])
    );

    const used = new Set();

    const slides = (Array.isArray(parsed.slides) ? parsed.slides : [])
      .map(slide => {
        const article = articleById.get(Number(slide.articleId));

        if (!article || used.has(article.articleId)) return null;
        used.add(article.articleId);

        return {
          headerText: String(slide.headerText || article.title).trim(),
          descPoints: Array.isArray(slide.descPoints)
            ? slide.descPoints.map(x => String(x).trim()).filter(Boolean).slice(0, 3)
            : [],
          englishDescription: String(
            slide.englishDescription || article.title
          ).trim(),
          sourceUrl: article.sourceUrl,
          publishedAt: article.publishedAt,
          articleId: article.articleId
        };
      })
      .filter(slide =>
        slide && slide.headerText && slide.descPoints.length
      );

    if (!slides.length) {
      throw new Error('Gemini did not return any valid cricket news slides.');
    }

    console.log(`[Cricket Gemini] Valid unique slides: ${slides.length}`);

    for (let i = 0; i < slides.length; i++) {
      slides[i].imagePath = await this.downloadNewsImage(
        slides[i],
        i,
        targetDir
      );
    }

    return slides;
  }

  static async downloadNewsImage(slide, index, targetDir) {
    const outputPath = path.join(targetDir, `news-image-${index + 1}.jpg`);
    const candidates = [];

    // Read Open Graph / Twitter image from the article page.
    try {
      const page = await axios.get(slide.sourceUrl, {
        timeout: 15000,
        maxRedirects: 5,
        responseType: 'text',
        headers: { 'User-Agent': 'Mozilla/5.0' }
      });

      const html = String(page.data || '');
      const metaTags = html.match(/<meta\b[^>]*>/gi) || [];

      for (const tag of metaTags) {
        const property = (
          tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i) || []
        )[1];

        const content = (
          tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i) || []
        )[1];

        if (
          content &&
          property &&
          /^(og:image|twitter:image)$/i.test(property)
        ) {
          candidates.push(content.replace(/&amp;/g, '&'));
        }
      }
    } catch (error) {
      console.warn(`[Image] Could not inspect article page: ${error.message}`);
    }

    for (const imageUrl of [...new Set(candidates)]) {
      try {
        if (!/^https?:\/\//i.test(imageUrl)) continue;

        const response = await axios.get(imageUrl, {
          responseType: 'arraybuffer',
          timeout: 20000,
          maxRedirects: 5,
          headers: { 'User-Agent': 'Mozilla/5.0' },
          maxContentLength: 12 * 1024 * 1024
        });

        const contentType = String(response.headers['content-type'] || '');
        if (!contentType.startsWith('image/')) continue;

        const imageBuffer = await sharp(Buffer.from(response.data))
          .rotate()
          .resize(900, 700, {
            fit: 'cover',
            position: 'centre'
          })
          .jpeg({ quality: 88 })
          .toBuffer();

        fs.writeFileSync(outputPath, imageBuffer);

        console.log(`[Image] Downloaded image for slide ${index + 1}`);
        return outputPath;

      } catch (error) {
        console.warn(`[Image] Candidate failed: ${error.message}`);
      }
    }

    // Fallback image.
    const fallbackSvg = `
      <svg width="900" height="700">
        <rect width="900" height="700" fill="#172c49"/>
        <text x="450" y="350"
          text-anchor="middle"
          fill="white"
          font-size="42"
          font-family="sans-serif">
          CRICKET NEWS
        </text>
      </svg>
    `;

    await sharp(Buffer.from(fallbackSvg))
      .jpeg({ quality: 85 })
      .toFile(outputPath);

    console.warn(`[Image] Fallback created for slide ${index + 1}`);
    return outputPath;
  }

  static async generateNewsVideoTask(timestamp) {
    ffmpeg.setFfmpegPath(ffmpegPath);

    const fontsDir = path.resolve(__dirname, '../fonts');

    process.env.FONTCONFIG_PATH = fontsDir;
    process.env.FONTCONFIG_FILE = path.join(fontsDir, 'fonts.conf');

    const fontPath = fs.existsSync('/opt/render/project/.fonts/NotoSansTamil.ttf')
      ? '/opt/render/project/.fonts/NotoSansTamil.ttf'
      : path.join(fontsDir, 'NotoSansTamil.ttf');

    if (!fs.existsSync(fontPath)) {
      console.warn(`[CricketModelWarning] Tamil font not found: ${fontPath}`);
    }

    const { folderDate, filename } = this.getFormattedDateIdentifiers();

    const outputsDir = path.join(__dirname, '../outputs');
    const targetDir = path.join(outputsDir, `video${folderDate}`);

    fs.mkdirSync(targetDir, { recursive: true });

    const finalVideoOutputPath = path.join(targetDir, filename);
    const relativeVideoPath = `video${folderDate}/${filename}`;

    const slides = await this.fetchTodayCricketNews(targetDir);

    const videoConfig = {
      totalWidth: 1280,
      height: 720,
      fps: 30,
      bgColor: '#0b1d3a',
      fontColor: '#ffffff',
      slides,
      defaultDurationPerSlide: 5
    };

    const wrapTextToLines = (value, maxChars = 36) => {
      const words = String(value || '').trim().split(/\s+/).filter(Boolean);
      const lines = [];
      let current = '';

      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;

        if (candidate.length <= maxChars) {
          current = candidate;
        } else {
          if (current) lines.push(current);
          current = word;
        }
      }

      if (current) lines.push(current);
      return lines;
    };

    const escapeXml = value => String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    const slideImages = [];
    const W = videoConfig.totalWidth;
    const H = videoConfig.height;

    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];

      const outputPng = path.join(
        targetDir,
        `slide_render_${Date.now()}_${i}.png`
      );

      slideImages.push(outputPng);

      const logoLeft = 30;
      const logoTop = 30;
      const logoSize = 72;

      const headerLeft = 125;
      const headerTop = 60;
      const headerFontSize = 30;
      const headerLineHeight = 42;
      const headerMaxChars = 55;

      const headerLines = wrapTextToLines(
        slide.headerText,
        headerMaxChars
      );

      const headerSvg = headerLines.map((line, index) =>
        `<tspan x="${headerLeft}" dy="${index === 0 ? 0 : headerLineHeight}">${escapeXml(line)}</tspan>`
      ).join('');

      const headerLastBaseline =
        headerTop + (headerLines.length - 1) * headerLineHeight;

      const dividerY = Math.max(130, headerLastBaseline + 32);
      const descTop = dividerY + 58;

      const bulletTextX = 32;
      const bodyTextX = 62;
      const bodyFontSize = 24;
      const bodyLineHeight = 35;
      const bodyMaxChars = 48;
      const pointGap = 17;

      const imageWidth = 330;
      const imageHeight = 280;
      const imageLeft = 915;
      const imageTop = descTop - 4;

      let resizedImgBuffer;

      try {
        resizedImgBuffer = await sharp(slide.imagePath)
          .resize(imageWidth, imageHeight, {
            fit: 'cover',
            position: 'centre'
          })
          .png()
          .toBuffer();
      } catch (error) {
        console.warn(`[Slide image] ${error.message}`);

        resizedImgBuffer = await sharp({
          create: {
            width: imageWidth,
            height: imageHeight,
            channels: 4,
            background: '#172c49'
          }
        }).png().toBuffer();
      }

      let logoBuffer = null;

      try {
        const logoPath = path.join(__dirname, '../logo.png');

        if (fs.existsSync(logoPath)) {
          logoBuffer = await sharp(logoPath)
            .resize(logoSize, logoSize, { fit: 'contain' })
            .png()
            .toBuffer();
        }
      } catch (error) {
        console.warn('[Logo Error]:', error.message);
      }

      let svg = `
        <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
          <style>
            .header {
              font-family: 'Noto Sans Tamil', sans-serif;
              font-size: ${headerFontSize}px;
              fill: ${videoConfig.fontColor};
              font-weight: bold;
            }

            .body {
              font-family: 'Noto Sans Tamil', sans-serif;
              font-size: ${bodyFontSize}px;
              fill: ${videoConfig.fontColor};
            }
          </style>

          <rect width="${W}" height="${H}" fill="${videoConfig.bgColor}"/>
          <rect x="10" y="10" width="1260" height="700"
            rx="18" fill="#10213e"/>

          <text x="${headerLeft}" y="${headerTop}" class="header">
            ${headerSvg}
          </text>

          <line x1="30" y1="${dividerY}" x2="1250"
            y2="${dividerY}" stroke="#52647d" stroke-width="1"/>
      `;

      let currentY = descTop;
      const maxDescriptionY = H - 35;

      for (const point of (slide.descPoints || [])) {
        const wrapped = wrapTextToLines(point, bodyMaxChars);

        if (currentY + bodyLineHeight > maxDescriptionY) break;

        svg += `
          <text x="${bulletTextX}" y="${currentY}"
            class="body" font-weight="bold">•</text>
        `;

        for (const line of wrapped) {
          if (currentY + bodyLineHeight > maxDescriptionY) break;

          svg += `
            <text x="${bodyTextX}" y="${currentY}"
              class="body">${escapeXml(line)}</text>
          `;

          currentY += bodyLineHeight;
        }

        currentY += pointGap;
      }

      svg += '</svg>';

      const textCanvas = await sharp(Buffer.from(svg))
        .png()
        .toBuffer();

      const compositeList = [
        { input: textCanvas, left: 0, top: 0 },
        { input: resizedImgBuffer, left: imageLeft, top: imageTop }
      ];

      if (logoBuffer) {
        compositeList.push({
          input: logoBuffer,
          left: logoLeft,
          top: logoTop
        });
      }

      await sharp({
        create: {
          width: W,
          height: H,
          channels: 4,
          background: videoConfig.bgColor
        }
      })
        .composite(compositeList)
        .png()
        .toFile(outputPng);

      console.log(`[Slide] ${i + 1}/${slides.length} rendered`);
    }

    const rawTextContent = slides.map(slide =>
      `${slide.headerText}. ${(slide.descPoints || []).join(' ')}`
    ).join('\n');

    const englishDescription = slides
      .map(slide => slide.englishDescription)
      .filter(Boolean)
      .join('\n\n');

    const apiKey = process.env.GEMINI_API_KEY;

    let seoDetails;
    let thumbnailDetails;

    try {
      if (!apiKey) throw new Error('GEMINI_API_KEY is missing');

      const ai = new GoogleGenAI({ apiKey });

      const seoResponse = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        contents: `
Create YouTube SEO metadata for this Tamil cricket news video.
Return JSON only with keys:
bestTitle, alternativeTitles, description,
englishDescription, tags.

Tamil news:
${rawTextContent}

English summaries:
${englishDescription}
`,
        config: { responseMimeType: 'application/json' }
      });

      const seo = JSON.parse(
        String(seoResponse.text || '{}')
          .replace(/```json|```/g, '')
          .trim()
      );

      seoDetails = {
        bestTitle: seo.bestTitle ||
          `${slides[0].headerText} | Cricket News Tamil`,

        alternativeTitles: Array.isArray(seo.alternativeTitles)
          ? seo.alternativeTitles
          : [],

        description: seo.description ||
          `${rawTextContent} #CricketTamil #TeamIndia #BCCI`,

        englishDescription: seo.englishDescription ||
          `${englishDescription} #CricketNews #TeamIndia`,

        tags: Array.isArray(seo.tags)
          ? seo.tags
          : ['Cricket Tamil', 'Team India', 'Cricket News']
      };

    } catch (error) {
      console.warn('[SEO] Using slide summaries as fallback:', error.message);

      seoDetails = {
        bestTitle: `${slides[0].headerText} | Cricket News Tamil`,

        alternativeTitles: [
          'இன்றைய முக்கிய கிரிக்கெட் செய்திகள் | Today Cricket News'
        ],

        description:
          `${rawTextContent} #CricketTamil #TeamIndia #BCCI`,

        englishDescription:
          `${englishDescription} #CricketNews #TeamIndia`,

        tags: [
          'Cricket Tamil',
          'Team India',
          'BCCI',
          'Cricket News',
          'Tamil Sports News'
        ]
      };
    }

    try {
      if (!apiKey) throw new Error('GEMINI_API_KEY is missing');

      const ai = new GoogleGenAI({ apiKey });

      const thumbResponse = await ai.models.generateContent({
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        contents: `
For this cricket news video, return JSON only:
{
  "primaryOption": {
    "headingText": "short Tamil headline",
    "visualPrompt": "English cinematic image prompt"
  },
  "secondaryOption": {
    "headingText": "short Tamil headline",
    "visualPrompt": "English cinematic image prompt"
  }
}
News: ${rawTextContent}
`,
        config: { responseMimeType: 'application/json' }
      });

      thumbnailDetails = JSON.parse(
        String(thumbResponse.text || '{}')
          .replace(/```json|```/g, '')
          .trim()
      );

    } catch (error) {
      console.warn('[Thumbnail prompt] Using fallback:', error.message);

      thumbnailDetails = {
        primaryOption: {
          headingText: 'இன்றைய கிரிக்கெட் அப்டேட்ஸ்!',
          visualPrompt:
            'Dramatic cinematic cricket stadium with international players in action, sports photography, 4k'
        },

        secondaryOption: {
          headingText: 'கிரிக்கெட்டில் இன்று என்ன நடந்தது?',
          visualPrompt:
            'Dynamic cricket action collage in a packed international stadium, dramatic lighting, 4k'
        }
      };
    }

    return new Promise((resolve, reject) => {
      const args = [];
      const filters = [];

      slideImages.forEach((imageFile, index) => {
        args.push(
          '-loop', '1',
          '-t', String(videoConfig.defaultDurationPerSlide),
          '-i', imageFile
        );

        filters.push(
          `[${index}:v]fps=${videoConfig.fps},format=yuv420p[s${index}]`
        );
      });

      const concat = slideImages
        .map((_, index) => `[s${index}]`)
        .join('') +
        `concat=n=${slideImages.length}:v=1:a=0[outv]`;

      filters.push(concat);

      args.push(
        '-filter_complex', filters.join(';'),
        '-map', '[outv]',
        '-c:v', 'libx264',
        '-preset', 'ultrafast',
        '-pix_fmt', 'yuv420p',
        '-y', finalVideoOutputPath
      );

      console.log('[FFmpeg] Starting video render...');

      const ffmpegProcess = spawn(ffmpegPath, args);
      let stderr = '';

      ffmpegProcess.stderr.on('data', chunk => {
        stderr += chunk.toString();
      });

      ffmpegProcess.on('error', error => reject(error));

      ffmpegProcess.on('close', code => {
        for (const file of slideImages) {
          try {
            fs.unlinkSync(file);
          } catch (_) {}
        }

        if (code === 0) {
          resolve({
            success: true,
            message:
              'Dynamic cricket news video, downloaded slide images and SEO metadata generated successfully!',

            videoPath: relativeVideoPath,
            seoDetails,
            thumbnailDetails,

            slides: slides.map(({
              headerText,
              descPoints,
              englishDescription,
              sourceUrl,
              publishedAt,
              imagePath
            }) => ({
              headerText,
              descPoints,
              englishDescription,
              sourceUrl,
              publishedAt,
              imageName: path.basename(imagePath)
            })),

            timestamp
          });
        } else {
          reject(
            new Error(
              `FFmpeg exited with code ${code}: ${stderr.slice(-3000)}`
            )
          );
        }
      });
    });
  }

  static async generateThumbnailTask(
    timestamp,
    customHeadline = 'இன்றைய கிரிக்கெட் அப்டேட்ஸ்!',
    customPrompt = null
  ) {
    const { folderDate } = this.getFormattedDateIdentifiers();

    const targetDir = path.join(
      __dirname,
      '../outputs',
      `video${folderDate}`
    );

    fs.mkdirSync(targetDir, { recursive: true });

    const outputName = `cricket_thumbnail_${Date.now()}.jpg`;
    const fullPath = path.join(targetDir, outputName);

    const cleanPrompt = String(
      customPrompt ||
      'A dramatic cinematic international cricket stadium with players in action, sports photojournalism, 4k'
    )
      .replace(/[^\x00-\x7F]/g, '')
      .trim()
      .slice(0, 400);

    let background;

    try {
      const imageUrl =
        `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=1280&height=720&nologo=true`;

      const response = await axios.get(imageUrl, {
        responseType: 'arraybuffer',
        timeout: 30000
      });

      background = await sharp(Buffer.from(response.data))
        .resize(1280, 720, { fit: 'cover' })
        .jpeg()
        .toBuffer();

    } catch (error) {
      console.warn('[Thumbnail] Image service failed:', error.message);

      background = await sharp({
        create: {
          width: 1280,
          height: 720,
          channels: 3,
          background: '#0b1d3a'
        }
      }).jpeg().toBuffer();
    }

    const headline = String(customHeadline)
      .replace(/[<>&"']/g, '');

    const lines = [];
    let line = '';

    for (const word of headline.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;

      if (next.length > 24 && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }

    if (line) lines.push(line);

    const textSvg = `
      <svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="shade">
            <stop offset="0%" stop-color="#000" stop-opacity=".94"/>
            <stop offset="75%" stop-color="#000" stop-opacity=".25"/>
            <stop offset="100%" stop-color="#000" stop-opacity="0"/>
          </linearGradient>
        </defs>

        <rect width="1280" height="720" fill="url(#shade)"/>

        <style>
          .headline {
            font-family: 'Noto Sans Tamil', sans-serif;
            font-size: 54px;
            font-weight: bold;
            fill: #fff;
          }
        </style>

        <text x="70" y="300" class="headline">
          ${lines.map((x, i) =>
            `<tspan x="70" dy="${i ? 75 : 0}">${x}</tspan>`
          ).join('')}
        </text>

        <rect x="0" y="650" width="1280" height="70"
          fill="#0b1d3a" opacity=".95"/>

        <text x="70" y="695" font-family="sans-serif"
          font-size="25" fill="#00e5ff" font-weight="bold">
          CRICKET TAMIL UPDATES
        </text>
      </svg>
    `;

    const composite = await sharp(background)
      .composite([
        { input: Buffer.from(textSvg), left: 0, top: 0 }
      ])
      .jpeg({ quality: 94 })
      .toBuffer();

    await fs.promises.writeFile(fullPath, composite);

    return `video${folderDate}/${outputName}`;
  }
}

module.exports = CricketModel;