
const { spawn } = require('child_process');
const ffmpegPath = require('ffmpeg-static');
const ffmpeg = require('fluent-ffmpeg');
const { GoogleGenAI } = require('@google/genai');
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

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

  static async generateNewsVideoTask(timestamp) {
    ffmpeg.setFfmpegPath(ffmpegPath);

    const fontsDir = path.resolve(__dirname, "../fonts");

    process.env.FONTCONFIG_PATH = fontsDir;
    process.env.FONTCONFIG_FILE = path.join(fontsDir, "fonts.conf");

    console.log("Tamil fonts directory:", fontsDir);
    console.log(
      "Tamil font exists:",
      fs.existsSync(path.join(fontsDir, "NotoSansTamil.ttf"))
    );

    console.log(`[CricketModel] Executing automated Tamil news video pipeline at ${timestamp}`);

    const bulletSymbol = '*';

    const fontPath = fs.existsSync('/opt/render/project/.fonts/NotoSansTamil.ttf')
      ? '/opt/render/project/.fonts/NotoSansTamil.ttf'
      : path.join(fontsDir, 'NotoSansTamil.ttf');

    if (!fs.existsSync(fontPath)) {
      console.warn(`[CricketModelWarning] Tamil font file not found: ${fontPath}`);
    }

    const { folderDate, filename } = this.getFormattedDateIdentifiers();
    const outputsDir = path.join(__dirname, '../outputs');
    const targetDir = path.join(outputsDir, `video${folderDate}`);

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const existingFiles = fs.readdirSync(targetDir).filter(file => file.endsWith('.mp4'));

    if (existingFiles.length >= 5) {
      console.log(`[CricketModel] Folder video${folderDate} reached ${existingFiles.length} videos. Purging all files...`);

      for (const file of existingFiles) {
        const filePathToDelete = path.join(targetDir, file);
        if (fs.existsSync(filePathToDelete)) {
          fs.unlinkSync(filePathToDelete);
        }
      }
    }

    const finalVideoOutputPath = path.join(targetDir, filename);
    const relativeVideoPath = `video${folderDate}/${filename}`;

    function wrapTextToLines(text, maxCharsPerLine = 36) {
      const words = String(text || '').trim().split(/\s+/).filter(Boolean);
      const lines = [];
      let currentLine = '';

      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;

        if (candidate.length <= maxCharsPerLine) {
          currentLine = candidate;
        } else {
          if (currentLine) lines.push(currentLine);
          currentLine = word;
        }
      }

      if (currentLine) lines.push(currentLine);
      return lines;
    }

    function escapeXml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    }

    const videoConfig = {
      totalWidth: 1280,
      height: 720,
      fps: 30,
      bgColor: '#0b1d3a',
      fontColor: '#ffffff',
      logoPath: 'logo.png',

      slides: [
        {
          headerText: 'பிட்ச் தன்மையை கடுமையாக சாடிய கௌதம் கம்பீர்! அவர் விடுத்த கடுமையான வார்னிங் பரபரப்பை ஏற்படுத்தியுள்ளது.',
          imagePath: 'picture1.jpg',
          descPoints: [
            "இந்திய கிரிக்கெட்டில் பிட்ச்கள் வெறும் பேட்டிங்குக்கு மட்டுமே சாதகமாக மாறுவது பவுலர்களின் எதிர்காலத்தை காலி செய்யும் என ஹெட் கோச் எச்சரித்துள்ளார்.",
            "இதுகுறித்து BCCI நிர்வாகத்திடம் அவர் விடுத்த கடுமையான வார்னிங் பரபரப்பை ஏற்படுத்தியுள்ளது.",
            "குறிப்பாக இளம் ஃபாஸ்ட் பவுலர்கள் மற்றும் ஸ்பின்னர்களின் திறமை வீணடிக்கப்படுவதாக கவலை தெரிவித்துள்ளார்."
          ]
        },
        {
          headerText: 'வேகப்பந்து வீச்சாளர்களுக்கு தனி பயிற்சி முகாம்!',
          imagePath: 'picture2.jpg',
          descPoints: [
            'அடுத்த தொடருக்கு முன்பாக வேகப்பந்து வீச்சாளர்களின் பணிச்சுமையை குறைக்க திட்டம்.',
            'தேசிய கிரிக்கெட் அகாடமியில் சிறப்பு பயிற்சி முகாம் நடத்த பிசிசிஐ முடிவெடுத்துள்ளது.',
            'இளம் வீரர்களுக்கு மூத்த பவுலர்கள் வழிகாட்ட ஏற்பாடு.'
          ]
        },
        {
          headerText: 'ரசிகர்களின் எதிர்பார்ப்பும் அடுத்த கட்ட நடவடிக்கைகளும்',
          imagePath: 'picture3.jpg',
          descPoints: [
            'ஹெட் கோச்சின் இந்த முயற்சி இந்திய அணியின் பந்துவீச்சை வலுப்படுத்தும் என நம்பிக்கை.',
            'வரவிருக்கும் தொடர்களில் பிட்ச் அமைப்பில் மாற்றங்கள் இருக்கும் என எதிர்பார்ப்பு.'
          ]
        }
      ],

      defaultDurationPerSlide: 4
    };

    const tempSlideImages = [];

    const generateSlideImages = async () => {
      for (let i = 0; i < videoConfig.slides.length; i++) {
        const slide = videoConfig.slides[i];

        const outputPng = path.join(
          targetDir,
          `slide_render_${Date.now()}_${i}.png`
        );

        tempSlideImages.push(outputPng);

        // =============================================
        // REFERENCE LAYOUT: LOGO + HEADER / DIVIDER /
        // DESCRIPTION LEFT / IMAGE RIGHT
        // =============================================

        const W = videoConfig.totalWidth;
        const H = videoConfig.height;

        // LOGO
        const logoLeft = 30;
        const logoTop = 30;
        const logoSize = 72;

        // HEADER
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

        // DIVIDER AND DESCRIPTION SPACING
        const headerLastBaseline =
          headerTop + ((headerLines.length - 1) * headerLineHeight);

        const dividerY = Math.max(
          130,
          headerLastBaseline + 32
        );

        // Extra gap between header and description
        const descTop = dividerY + 58;

        // DESCRIPTION
        const descLeft = 30;
        const bulletTextX = 32;
        const bodyTextX = 62;
        const bodyFontSize = 24;
        const bodyLineHeight = 35;
        const bodyMaxChars = 48;
        const pointGap = 17;

        // IMAGE - RIGHT SIDE
        const imageWidth = 330;
        const imageHeight = 280;
        const imageLeft = 915;
        const imageTop = descTop - 4;

        // PROCESS IMAGE
        let resizedImgBuffer;

        try {
          const imgFullPath = path.isAbsolute(slide.imagePath)
            ? slide.imagePath
            : path.join(__dirname, '..', slide.imagePath);

          const imageToProcess = fs.existsSync(imgFullPath)
            ? imgFullPath
            : slide.imagePath;

          resizedImgBuffer = await sharp(imageToProcess)
            .resize(imageWidth, imageHeight, {
              fit: 'cover',
              position: 'centre'
            })
            .png()
            .toBuffer();

        } catch (e) {
          console.error(`[Image Error for ${slide.imagePath}]:`, e.message);

          resizedImgBuffer = await sharp({
            create: {
              width: imageWidth,
              height: imageHeight,
              channels: 4,
              background: '#172c49'
            }
          }).png().toBuffer();
        }

        // LOAD LOGO
        let logoBuffer = null;

        try {
          const logoFullPath = path.join(__dirname, '../logo.png');

          if (fs.existsSync(logoFullPath)) {
            logoBuffer = await sharp(logoFullPath)
              .resize(logoSize, logoSize, { fit: 'contain' })
              .png()
              .toBuffer();
          }

        } catch (e) {
          console.warn('[Logo Error]:', e.message);
        }

        // SVG
        let svgContent = `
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

            <rect x="10" y="10"
                  width="1260" height="700"
                  rx="18" fill="#10213e"/>

            <text x="${headerLeft}"
                  y="${headerTop}"
                  class="header">${headerSvg}</text>

            <line x1="30"
                  y1="${dividerY}"
                  x2="1250"
                  y2="${dividerY}"
                  stroke="#52647d"
                  stroke-width="1"/>
        `;

        // DESCRIPTION BULLETS
        let currentY = descTop;
        const maxDescriptionY = H - 35;

        for (const point of (slide.descPoints || [])) {
          const wrappedLines = wrapTextToLines(
            point,
            bodyMaxChars
          );

          if (currentY + bodyLineHeight > maxDescriptionY) break;

          svgContent += `
            <text x="${bulletTextX}"
                  y="${currentY}"
                  class="body"
                  font-weight="bold">*</text>
          `;

          for (const line of wrappedLines) {
            if (currentY + bodyLineHeight > maxDescriptionY) break;

            svgContent += `
              <text x="${bodyTextX}"
                    y="${currentY}"
                    class="body">${escapeXml(line)}</text>
            `;

            currentY += bodyLineHeight;
          }

          currentY += pointGap;
        }

        svgContent += '</svg>';

        // SVG TO PNG
        const textCanvasBuffer = await sharp(
          Buffer.from(svgContent)
        )
          .png()
          .toBuffer();

        // COMPOSITE
        const compositeList = [
          {
            input: textCanvasBuffer,
            left: 0,
            top: 0
          },
          {
            input: resizedImgBuffer,
            left: imageLeft,
            top: imageTop
          }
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

        console.log(`Slide ${i + 1} generated: ${outputPng}`);
      }

      return tempSlideImages;
    };

    // =============================================
    // GEMINI SEO AND THUMBNAIL PROMPT
    // =============================================

    async function generateSEOAndThumbnailPrompt() {
      const rawTextContent = videoConfig.slides.map(slide => {
        const headline = slide.headerText || '';
        const details = Array.isArray(slide.descPoints)
          ? slide.descPoints.join(' ')
          : '';

        return `${headline}: ${details}`;
      }).join(' ');

      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey) {
        const fallbackHeadline =
          videoConfig.slides[0]?.headerText || "கிரிக்கெட் செய்தி";

        return {
          seoDetails: {
            bestTitle: `${fallbackHeadline} | Gautam Gambhir Warning to BCCI`,

            alternativeTitles: [
              `பிட்ச் விவகாரத்தில் கம்பீர் அதிரடி | Indian Cricket Pitch Controversy`,
              `பிசிசிஐ எடுத்த முக்கிய முடிவு | Team India Fast Bowlers Special Camp`
            ],

            description: rawTextContent + " #CricketTamil #TeamIndia #BCCI",

            tags: [
              "Cricket Tamil",
              "Gautam Gambhir",
              "Team India",
              "BCCI",
              "Tamil Sports News"
            ]
          },

          thumbnailDetails: {
            primaryOption: {
              headingText: "பிட்ச் விவகாரம்: கம்பீர் அதிரடி எச்சரிக்கை!",
              visualPrompt: "A dramatic cinematic sports photo of Indian head coach Gautam Gambhir looking intense during a stadium press conference, dark high contrast lighting, sports journalism photography, 4k"
            },

            secondaryOption: {
              headingText: "வேகப்பந்து வீச்சாளர்களுக்கு புதிய பிளான்!",
              visualPrompt: "A dramatic low angle shot of an Indian fast bowler bowling on a cricket pitch under bright stadium floodlights, dynamic action motion blur, 4k resolution"
            }
          }
        };
      }

      try {
        const ai = new GoogleGenAI({ apiKey });

        const promptText = `
          You are a top YouTube SEO strategist and thumbnail designer for a viral Tamil cricket channel.

          Analyze the following cricket news content across all slides and generate YouTube SEO metadata and thumbnail specifications.

          NEWS CONTENT:
          ${rawTextContent}

          OUTPUT RULES:

          1. "bestTitle": Combine Tamil and English separated by a pipe symbol "|". Example: "தமிழ் தலைப்பு | English Title". Under 70 characters.

          2. "alternativeTitles": Provide 2 alternative titles following the exact "Tamil | English" format.

          3. "description": Write a single, clean, cohesive narrative paragraph in Tamil summarizing the news. DO NOT include line breaks or slide numbers. End with relevant hashtags.

          4. "tags": Provide 12 to 18 trending, high-volume search tags (mix of Tamil and English terms).

          5. "thumbnailDetails": Provide two distinct thumbnail variations:

             - "primaryOption":
                - "headingText": A short, high-CTR, 3 to 6 word Tamil headline (under 35 characters).
                - "visualPrompt": Pure ENGLISH image prompt describing the primary visual scene. NO Tamil characters.

             - "secondaryOption":
                - "headingText": An alternative punchy 3 to 6 word Tamil headline.
                - "visualPrompt": Pure ENGLISH image prompt describing a complementary visual scene. NO Tamil characters.

          Return ONLY a valid JSON object matching this structure (no markdown fences or code blocks):

          {
            "seoDetails": {
              "bestTitle": "Tamil Title | English Title",
              "alternativeTitles": [
                "Tamil Alt 1 | English Alt 1",
                "Tamil Alt 2 | English Alt 2"
              ],
              "description": "Clean Tamil narrative text #hashtags",
              "tags": ["tag1", "tag2", "tag3", "tag4", "tag5"]
            },
            "thumbnailDetails": {
              "primaryOption": {
                "headingText": "முதன்மை தமிழ் தலைப்பு",
                "visualPrompt": "Primary English visual description for photo generation"
              },
              "secondaryOption": {
                "headingText": "இரண்டாவது தமிழ் தலைப்பு",
                "visualPrompt": "Secondary English visual description for photo generation"
              }
            }
          }
        `;

        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: promptText
        });

        const textResponse = response.text
          ? response.text.trim()
          : '';

        const cleanedJson = textResponse
          .replace(/```json/g, '')
          .replace(/```/g, '')
          .trim();

        return JSON.parse(cleanedJson);

      } catch (error) {
        console.error(
          'Error generating dynamic AI SEO metadata, using fallback:',
          error.message
        );

        const fallbackHeadline =
          videoConfig.slides[0]?.headerText || "கிரிக்கெட் செய்தி";

        return {
          seoDetails: {
            bestTitle: `${fallbackHeadline} | Gautam Gambhir Pitch Statement`,

            alternativeTitles: [
              `பிசிசிஐக்கு எச்சரிக்கை விடுத்த கம்பீர் | BCCI Warned By Gautam Gambhir`
            ],

            description: rawTextContent + " #CricketTamil #TeamIndia #BCCI",

            tags: [
              "Cricket Tamil",
              "Gautam Gambhir",
              "Team India",
              "BCCI"
            ]
          },

          thumbnailDetails: {
            primaryOption: {
              headingText: "பிட்ச் விவகாரத்தில் கம்பீர் அதிரடி!",
              visualPrompt: "A dramatic cinematic shot of Indian cricket coach Gautam Gambhir standing on a cricket pitch under stadium floodlights, highly detailed, 4k"
            },

            secondaryOption: {
              headingText: "பிசிசிஐக்கு கம்பீர் கொடுத்த எச்சரிக்கை!",
              visualPrompt: "Close up portrait of an intense cricket coach gesturing during a press conference under bright studio lights, 4k resolution"
            }
          }
        };
      }
    }

    // =============================================
    // FFMPEG VIDEO GENERATION
    // =============================================

    return new Promise(async (resolve, reject) => {
      try {
        console.log(
          `Generating dynamic SEO metadata and Thumbnail prompt across all slides via Gemini...`
        );

        const metadataResult = await generateSEOAndThumbnailPrompt();

        console.log(
          `Rendering ${videoConfig.slides.length} Tamil slides via Sharp...`
        );

        const slideImages = await generateSlideImages();

        let ffmpegArgs = [];
        let filterParts = [];

        slideImages.forEach((imgFile, idx) => {
          ffmpegArgs.push(
            '-loop',
            '1',
            '-t',
            videoConfig.defaultDurationPerSlide.toString(),
            '-i',
            imgFile
          );

          filterParts.push(
            `[${idx}:v]fps=${videoConfig.fps},format=yuv420p[s${idx}]`
          );
        });

        let concatStr = '';

        slideImages.forEach((_, idx) => {
          concatStr += `[s${idx}]`;
        });

        concatStr += `concat=n=${slideImages.length}:v=1:a=0[outv]`;

        filterParts.push(concatStr);

        ffmpegArgs.push('-filter_complex', filterParts.join(';'));
        ffmpegArgs.push('-map', '[outv]');
        ffmpegArgs.push('-c:v', 'libx264');
        ffmpegArgs.push('-preset', 'ultrafast');
        ffmpegArgs.push('-pix_fmt', 'yuv420p');
        ffmpegArgs.push('-y', finalVideoOutputPath);

        console.log('Stitching video via FFmpeg...');

        const ffmpegProcess = spawn(ffmpegPath, ffmpegArgs);

        ffmpegProcess.on('close', (code) => {
          slideImages.forEach(file => {
            try {
              fs.unlinkSync(file);
            } catch (e) { }
          });

          if (code === 0) {
            console.log(`\nSuccess! Video ready at: ${relativeVideoPath}`);

            resolve({
              success: true,
              message: 'Dynamic news video, optimized SEO metadata, and thumbnail specs generated successfully!',
              videoPath: relativeVideoPath,
              seoDetails: metadataResult.seoDetails,
              thumbnailDetails: metadataResult.thumbnailDetails,
              timestamp
            });

          } else {
            reject(
              new Error(`FFmpeg process exited with error code ${code}`)
            );
          }
        });

      } catch (err) {
        reject(err);
      }
    });
  }

  // =============================================
  // THUMBNAIL GENERATION
  // =============================================

  static async generateThumbnailTask(
    timestamp,
    customHeadline = "பிட்ச் விவகாரத்தில் கம்பீர் அதிரடி!",
    customPrompt = null
  ) {
    const fontFileName = 'NotoSansTamil.ttf';

    const { folderDate } = this.getFormattedDateIdentifiers();

    const targetDir = path.join(
      __dirname,
      '../outputs',
      `video${folderDate}`
    );

    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const outputThumbnailPath = path.join(
      `video${folderDate}`,
      `cricket_thumbnail_${Date.now()}.jpg`
    );

    const fullThumbnailPath = path.join(
      __dirname,
      '../outputs',
      outputThumbnailPath
    );

    try {
      const defaultVisualPrompt =
        "A dramatic cinematic shot of Indian cricket coach Gautam Gambhir looking intense and serious in a stadium press room, high contrast, sports photojournalism style, 4k";

      let rawPrompt = customPrompt || defaultVisualPrompt;

      let cleanPrompt = rawPrompt
        .replace(/[^\x00-\x7F]/g, "")
        .replace(/[^a-zA-Z0-9\s,]/g, "")
        .trim()
        .substring(0, 200);

      if (!cleanPrompt) {
        cleanPrompt =
          "A dramatic cinematic shot of cricket stadium floodlights, highly detailed, 4k";
      }

      let bgBase64 = '';

      try {
        console.log(
          `Generating base AI image with clean prompt: "${cleanPrompt}"...`
        );

        const aiImageUrl =
          `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=1280&height=720&nologo=true&seed=${Date.now()}`;

        const aiImageResponse = await axios.get(aiImageUrl, {
          responseType: 'arraybuffer',
          timeout: 10000
        });

        const bgImageBuffer = Buffer.from(aiImageResponse.data);

        bgBase64 =
          `data:image/jpeg;base64,${bgImageBuffer.toString('base64')}`;

      } catch (apiError) {
        console.warn(
          `⚠️ AI Image API returned error (${apiError.message}). Falling back to local Sharp canvas...`
        );

        if (fs.existsSync('picture1.jpg')) {
          const localImgBuffer = fs.readFileSync('picture1.jpg');

          bgBase64 =
            `data:image/jpeg;base64,${localImgBuffer.toString('base64')}`;

        } else {
          const fallbackBg = await sharp({
            create: {
              width: 1280,
              height: 720,
              channels: 4,
              background: '#0b1d3a'
            }
          }).png().toBuffer();

          bgBase64 =
            `data:image/png;base64,${fallbackBg.toString('base64')}`;
        }
      }

      let logoBase64 = '';

      try {
        if (fs.existsSync('logo.png')) {
          const logoBuffer = fs.readFileSync('logo.png');

          logoBase64 =
            `data:image/png;base64,${logoBuffer.toString('base64')}`;
        }
      } catch (e) { }

      const svgThumbnail = `
        <svg width="1280" height="720" xmlns="http://www.w3.org/2000/svg">

          <style>
            @font-face {
              font-family: 'TamilFont';
              src: url('${fontFileName}');
            }

            .headline {
              font-family: 'TamilFont', sans-serif;
              font-size: 52px;
              font-weight: bold;
              fill: #ffffff;
            }

            .highlight {
              font-family: 'TamilFont', sans-serif;
              font-size: 52px;
              font-weight: bold;
              fill: #ffeb3b;
            }
          </style>

          <image href="${bgBase64}"
                 x="0" y="0"
                 width="1280" height="720"
                 preserveAspectRatio="xMidYMid slice"/>

          <defs>
            <linearGradient id="textGrad"
                            x1="0%" y1="0%"
                            x2="100%" y2="0%">

              <stop offset="0%"
                    stop-color="#000000"
                    stop-opacity="0.95"/>

              <stop offset="60%"
                    stop-color="#000000"
                    stop-opacity="0.80"/>

              <stop offset="85%"
                    stop-color="#000000"
                    stop-opacity="0.30"/>

              <stop offset="100%"
                    stop-color="#000000"
                    stop-opacity="0.0"/>
            </linearGradient>
          </defs>

          <rect width="1280" height="720"
                fill="url(#textGrad)"/>

          ${logoBase64
            ? `<image href="${logoBase64}" x="1150" y="40" width="80" height="80"/>`
            : ''}

          <text x="70" y="320" class="headline">

            <tspan x="70" dy="0">
              ${customHeadline.substring(0, 28)}
            </tspan>

            ${customHeadline.length > 28
              ? `<tspan x="70" dy="70" class="highlight">${customHeadline.substring(28, 56)}</tspan>`
              : ''}

            ${customHeadline.length > 56
              ? `<tspan x="70" dy="70">${customHeadline.substring(56, 85)}</tspan>`
              : ''}

          </text>

          <rect x="0" y="650"
                width="1280" height="70"
                fill="#0b1d3a"
                opacity="0.95"/>

          <text x="70" y="694"
                font-family="'TamilFont', sans-serif"
                font-size="24px"
                fill="#00e5ff"
                font-weight="bold">

            CRICKET TAMIL UPDATES • நேரலை உடனுக்குடன்

          </text>

        </svg>
      `;

      await sharp(Buffer.from(svgThumbnail))
        .jpeg({ quality: 95 })
        .toFile(fullThumbnailPath);

      console.log(
        `Success! High-impact thumbnail created at: ${outputThumbnailPath}`
      );

      return outputThumbnailPath;

    } catch (error) {
      console.error('Error generating thumbnail:', error.message);
      throw error;
    }
  }
}

module.exports = CricketModel;
