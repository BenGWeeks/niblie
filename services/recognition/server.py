"""Local detection and visual features. No identities are learned or returned here."""
import base64
import io
import os
import secrets
import threading
from contextlib import asynccontextmanager

import torch
import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from fastapi import FastAPI, Header, HTTPException
from PIL import Image, ImageOps, ImageFilter, ImageStat
from pydantic import BaseModel, Field
from torchvision.ops import nms
from transformers import RTDetrImageProcessor, RTDetrV2ForObjectDetection

DETECTOR = "PekingU/rtdetr_v2_r18vd"
EMBEDDER = "open-noodle/pet-recognition-small"
EMBEDDER_REVISION = "9dd4c915be29a81b116b3e30eb996c59d0e7ede0"
MODEL_VERSION = "rtdetr-v2-r18+pet-reid-small-v1"
lock = threading.Lock()
models = {}
Image.MAX_IMAGE_PIXELS = 20_000_000

@asynccontextmanager
async def lifespan(app):
    if len(os.environ.get("RECOGNITION_TOKEN", "")) < 32:
        raise RuntimeError("Set a private RECOGNITION_TOKEN of at least 32 characters.")
    torch.set_num_threads(int(os.environ.get("RECOGNITION_THREADS", "4")))
    device = "cuda" if torch.cuda.is_available() else "cpu"
    models.update(device=device,
        detector_processor=RTDetrImageProcessor.from_pretrained(DETECTOR),
        detector=RTDetrV2ForObjectDetection.from_pretrained(DETECTOR).eval().to(device),
        embedder=ort.InferenceSession(hf_hub_download(EMBEDDER, "recognition/model.onnx", revision=EMBEDDER_REVISION), providers=["CPUExecutionProvider"]))
    yield

app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
class Encode(BaseModel):
    images: list[str] = Field(min_length=1, max_length=12)
    refine: bool = False
    detection_threshold: float = Field(default=0.6, ge=0.25, le=0.8, alias="detectionThreshold")

def auth(authorization):
    expected = "Bearer " + os.environ.get("RECOGNITION_TOKEN", "")
    if not authorization or not secrets.compare_digest(authorization, expected):
        raise HTTPException(401, "Invalid recognition credentials.")

@app.get("/health")
def health(authorization: str | None = Header(default=None)):
    auth(authorization)
    return {"ready": bool(models), "model": MODEL_VERSION, "device": models.get("device")}

def clear_crop(crop):
    # Compare at a fixed scale. Reject extreme lighting, low contrast,
    # and crops with almost no edge detail before matching a skipped still.
    grey = crop.convert("L").resize((96, 96))
    stats = ImageStat.Stat(grey)
    edges = grey.filter(ImageFilter.FIND_EDGES).crop((2, 2, 94, 94))
    return 22 < stats.mean[0] < 238 and stats.stddev[0] >= 12 and ImageStat.Stat(edges).mean[0] >= 5

@app.post("/encode")
def encode(payload: Encode, authorization: str | None = Header(default=None)):
    auth(authorization)
    if not lock.acquire(blocking=False):
        raise HTTPException(429, "Recognition is busy.")
    try:
        images = []
        for value in payload.images:
            if len(value) > 5_600_000:
                raise HTTPException(413, "Image too large.")
            try:
                image = Image.open(io.BytesIO(base64.b64decode(value, validate=True)))
                if image.width * image.height > 20_000_000:
                    raise ValueError("Image too large")
                images.append(ImageOps.exif_transpose(image).convert("RGB"))
            except Exception:
                raise HTTPException(400, "Invalid image.") from None
        result = []
        with torch.inference_mode():
            for image in images:
                inputs = models["detector_processor"](images=image, return_tensors="pt").to(models["device"])
                output = models["detector"](**inputs)
                detected = models["detector_processor"].post_process_object_detection(
                    output, target_sizes=torch.tensor([[image.height, image.width]], device=models["device"]), threshold=payload.detection_threshold)[0]
                allowed = [(i, models["detector"].config.id2label[int(label)]) for i, label in enumerate(detected["labels"])
                    if models["detector"].config.id2label[int(label)] in {"cat", "dog", "sheep", "cow", "horse", "bird"}]
                indices = torch.tensor([i for i, _ in allowed], device=models["device"], dtype=torch.long)
                keep = nms(detected["boxes"][indices], detected["scores"][indices], 0.70 if payload.refine else 0.45).tolist() if len(indices) else []
                detections, crops = [], []
                for k in keep[:8]:
                    i, species = allowed[k]
                    box = detected["boxes"][i].tolist()
                    x1,y1,x2,y2 = box
                    if x2-x1 < 24 or y2-y1 < 24 or (x2-x1)*(y2-y1) < image.width*image.height*0.003:
                        continue
                    dx,dy=(x2-x1)*0.06,(y2-y1)*0.06
                    crop=image.crop((max(0,int(x1-dx)),max(0,int(y1-dy)),min(image.width,int(x2+dx)),min(image.height,int(y2+dy))))
                    crops.append(crop.resize((224,224),Image.Resampling.BICUBIC))
                    detections.append({"species":species,"box":[round(v,1) for v in box],"detectionScore":round(float(detected["scores"][i]),4)})
                    if payload.refine:
                        detections[-1]["clear"] = clear_crop(crop)
                if crops:
                    pixels=np.stack([np.asarray(crop,dtype=np.float32).transpose(2,0,1)/255.0 for crop in crops])
                    pixels=(pixels-np.array([0.485,0.456,0.406],dtype=np.float32)[None,:,None,None])/np.array([0.229,0.224,0.225],dtype=np.float32)[None,:,None,None]
                    features=models["embedder"].run(None,{"input":pixels})[0]
                    features=(features/np.maximum(np.linalg.norm(features,axis=1,keepdims=True),1e-12)).tolist()
                    for detection, feature in zip(detections, features):
                        detection["embedding"]=feature
                result.append(detections)
        return {"model":MODEL_VERSION,"frames":result}
    finally:
        lock.release()
