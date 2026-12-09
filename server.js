
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const OpenAI = require("openai");
const ffmpeg = require("fluent-ffmpeg");
const ffmpegPath = require("ffmpeg-static");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 10000;

ffmpeg.setFfmpegPath(ffmpegPath);

app.use(cors());
app.use(express.json());

const ai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const TEMP = os.tmpdir();
const AUDIO_DIR = path.join(TEMP, "translator-audio");

fs.mkdirSync(AUDIO_DIR, { recursive: true });

app.use("/audio", express.static(AUDIO_DIR));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error("Please upload a video file"));
    }
  }
});

app.get("/", (req, res) => {
  res.json({
    app: "Myanmar Video Translator",
    status: "online",
    version: "1.0"
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/translate", upload.single("video"), async (req, res) => {
  let videoPath;
  let audioPath;
  let outputPath;

  try {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("AI API key is not configured");
    }

    if (!req.file) {
      return res.status(400).json({
        error: "Video file required"
      });
    }

    const id = crypto.randomUUID();

    videoPath = path.join(TEMP, id + ".mp4");
    audioPath = path.join(TEMP, id + ".mp3");
    outputPath = path.join(AUDIO_DIR, id + ".mp3");

    fs.writeFileSync(videoPath, req.file.buffer);

    // Extract audio from video
    await new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .audioCodec("libmp3lame")
        .audioBitrate("64k")
        .format("mp3")
        .on("end", resolve)
        .on("error", reject)
        .save(audioPath);
    });

    const audioSize = fs.statSync(audioPath).size;

    if (audioSize > 24 * 1024 * 1024) {
      throw new Error("Audio too large. Use a shorter video.");
    }

    // Speech to text with timestamps
    const source = req.body.source || "auto";

    const transcriptionOptions = {
      file: fs.createReadStream(audioPath),
      model: "whisper-1",
      response_format: "verbose_json",
      timestamp_granularities: ["segment"]
    };

    if (source !== "auto") {
      transcriptionOptions.language = source;
    }

    const transcript = await ai.audio.transcriptions.create(
      transcriptionOptions
    );

    const segments = transcript.segments || [];

    if (!segments.length) {
      throw new Error("No speech detected in video");
    }

    // Translate segments into Burmese
    const inputSegments = segments.map((s, i) => ({
      id: i,
      text: s.text
    }));

    const translatedResult = await ai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Translate each supplied speech segment naturally into Burmese Myanmar language. Preserve meaning, names and context. Return valid JSON with a translations array. Each item must contain id and text. Do not add explanations."
        },
        {
          role: "user",
          content: JSON.stringify(inputSegments)
        }
      ]
    });

    const translatedJSON = JSON.parse(
      translatedResult.choices[0].message.content
    );

    const translatedMap = new Map(
      translatedJSON.translations.map(item => [
        Number(item.id),
        item.text
      ])
    );

    const subtitles = segments.map((s, i) => ({
      start: s.start,
      end: s.end,
      text: translatedMap.get(i) || s.text
    }));

    const translation = subtitles
      .map(s => s.text)
      .join(" ");

    const mode = req.body.mode || "both";

    let audioUrl = null;

    // Generate Burmese speech
    if (mode !== "subtitle") {
      const speech = await ai.audio.speech.create({
        model: "gpt-4o-mini-tts",
        voice: "coral",
        input: translation,
        instructions:
          "Speak clearly and naturally in Burmese Myanmar language."
      });

      const buffer = Buffer.from(
        await speech.arrayBuffer()
      );

      fs.writeFileSync(outputPath, buffer);

      audioUrl =
        `${req.protocol}://${req.get("host")}/audio/${id}.mp3`;

      // Temporary audio cleanup
      const timer = setTimeout(() => {
        fs.promises.unlink(outputPath).catch(() => {});
      }, 2 * 60 * 60 * 1000);

      if (timer.unref) timer.unref();
    }

    res.json({
      success: true,
      originalLanguage: transcript.language,
      transcript: transcript.text,
      translation,
      subtitles,
      audioUrl
    });

  } catch (error) {
    console.error("Translation error:", error);

    res.status(500).json({
      error: error.message || "Translation failed"
    });

  } finally {
    for (const file of [videoPath, audioPath]) {
      if (file) {
        fs.promises.unlink(file).catch(() => {});
      }
    }
  }
});

app.use((err, req, res, next) => {
  console.error(err.message);

  res.status(400).json({
    error: err.message
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Myanmar Video Translator running on " + PORT);
});
        
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const OpenAI = require("openai");
const ffmpeg = require("fluent-ffmpeg");
const ffmpegPath = require("ffmpeg-static");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 10000;

ffmpeg.setFfmpegPath(ffmpegPath);

app.use(cors());
app.use(express.json());

const ai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

const TEMP = os.tmpdir();
const AUDIO_DIR = path.join(TEMP, "translator-audio");

fs.mkdirSync(AUDIO_DIR, { recursive: true });

app.use("/audio", express.static(AUDIO_DIR));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("video/")) {
      cb(null, true);
    } else {
      cb(new Error("Please upload a video file"));
    }
  }
});

app.get("/", (req, res) => {
  res.json({
    app: "Myanmar Video Translator",
    status: "online",
    version: "1.0"
  });
});

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

app.post("/translate", upload.single("video"), async (req, res) => {
  let videoPath;
  let audioPath;
  let outputPath;

  try {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("AI API key is not configured");
    }

    if (!req.file) {
      return res.status(400).json({
        error: "Video file required"
      });
    }

    const id = crypto.randomUUID();

    videoPath = path.join(TEMP, id + ".mp4");
    audioPath = path.join(TEMP, id + ".mp3");
    outputPath = path.join(AUDIO_DIR, id + ".mp3");

    fs.writeFileSync(videoPath, req.file.buffer);

    // Extract audio from video
    await new Promise((resolve, reject) => {
      ffmpeg(videoPath)
        .noVideo()
        .audioCodec("libmp3lame")
        .audioBitrate("64k")
        .format("mp3")
        .on("end", resolve)
        .on("error", reject)
        .save(audioPath);
    });

    const audioSize = fs.statSync(audioPath).size;

    if (audioSize > 24 * 1024 * 1024) {
      throw new Error("Audio too large. Use a shorter video.");
    }

    // Speech to text with timestamps
    const source = req.body.source || "auto";

    const transcriptionOptions = {
      file: fs.createReadStream(audioPath),
      model: "whisper-1",
      response_format: "verbose_json",
      timestamp_granularities: ["segment"]
    };

    if (source !== "auto") {
      transcriptionOptions.language = source;
    }

    const transcript = await ai.audio.transcriptions.create(
      transcriptionOptions
    );

    const segments = transcript.segments || [];

    if (!segments.length) {
      throw new Error("No speech detected in video");
    }

    // Translate segments into Burmese
    const inputSegments = segments.map((s, i) => ({
      id: i,
      text: s.text
    }));

    const translatedResult = await ai.chat.completions.create({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Translate each supplied speech segment naturally into Burmese Myanmar language. Preserve meaning, names and context. Return valid JSON with a translations array. Each item must contain id and text. Do not add explanations."
        },
        {
          role: "user",
          content: JSON.stringify(inputSegments)
        }
      ]
    });

    const translatedJSON = JSON.parse(
      translatedResult.choices[0].message.content
    );

    const translatedMap = new Map(
      translatedJSON.translations.map(item => [
        Number(item.id),
        item.text
      ])
    );

    const subtitles = segments.map((s, i) => ({
      start: s.start,
      end: s.end,
      text: translatedMap.get(i) || s.text
    }));

    const translation = subtitles
      .map(s => s.text)
      .join(" ");

    const mode = req.body.mode || "both";

    let audioUrl = null;

    // Generate Burmese speech
    if (mode !== "subtitle") {
      const speech = await ai.audio.speech.create({
        model: "gpt-4o-mini-tts",
        voice: "coral",
        input: translation,
        instructions:
          "Speak clearly and naturally in Burmese Myanmar language."
      });

      const buffer = Buffer.from(
        await speech.arrayBuffer()
      );

      fs.writeFileSync(outputPath, buffer);

      audioUrl =
        `${req.protocol}://${req.get("host")}/audio/${id}.mp3`;

      // Temporary audio cleanup
      const timer = setTimeout(() => {
        fs.promises.unlink(outputPath).catch(() => {});
      }, 2 * 60 * 60 * 1000);

      if (timer.unref) timer.unref();
    }

    res.json({
      success: true,
      originalLanguage: transcript.language,
      transcript: transcript.text,
      translation,
      subtitles,
      audioUrl
    });

  } catch (error) {
    console.error("Translation error:", error);

    res.status(500).json({
      error: error.message || "Translation failed"
    });

  } finally {
    for (const file of [videoPath, audioPath]) {
      if (file) {
        fs.promises.unlink(file).catch(() => {});
      }
    }
  }
});

app.use((err, req, res, next) => {
  console.error(err.message);

  res.status(400).json({
    error: err.message
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Myanmar Video Translator running on " + PORT);
});
    
