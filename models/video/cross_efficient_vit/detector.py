import os
import sys
import gc
from collections import OrderedDict

import cv2
import numpy as np
import torch
import yaml

from albumentations import Compose, PadIfNeeded
from facenet_pytorch import MTCNN

from deepsafe_sdk import VideoModel, PredictionResult


# ============================================================
# PATH SETUP
# ============================================================

app_dir = os.path.dirname(os.path.abspath(__file__))

for subpath in [
    "model_code/cross-efficient-vit",
    "model_code/efficient-vit",
    "model_code/preprocessing",
    "model_code/cross-efficient-vit/efficient_net",
]:
    abs_path = os.path.join(app_dir, subpath)

    if abs_path not in sys.path:
        sys.path.insert(0, abs_path)


from cross_efficient_vit import CrossEfficientViT
from efficient_vit import EfficientViT
from transforms.albu import IsotropicResize


# ============================================================
# CONFIGURATION
# ============================================================

FACE_THRESHOLDS = [0.7, 0.8, 0.8]
MTCNN_MIN_FACE_SIZE = 40

DEFAULT_FRAMES = 15


class CrossEfficientViTDetector(VideoModel):

    def __init__(self, **kwargs):
        super().__init__(**kwargs)

        self.frames_per_video = int(
            os.environ.get(
                "FRAMES_PER_VIDEO",
                str(DEFAULT_FRAMES)
            )
        )

        use_gpu = (
            os.environ.get("USE_GPU", "false").lower()
            == "true"
        )

        self.device = torch.device(
            "cuda"
            if use_gpu and torch.cuda.is_available()
            else "cpu"
        )

        self.variant = os.environ.get(
            "DEFAULT_MODEL_VARIANT",
            "cross_efficient_vit"
        )

        self.model = None
        self.face_detector = None
        self.face_transform = None
        self.config = None

    # ========================================================
    # LOAD MODEL
    # ========================================================

    def load(self):

        model_paths = {
            "cross_efficient_vit": self.weights_path(
                "model_code/cross-efficient-vit/"
                "pretrained_models/"
                "cross_efficient_vit.pth"
            ),

            "efficient_vit": self.weights_path(
                "model_code/efficient-vit/"
                "pretrained_models/"
                "efficient_vit.pth"
            ),
        }

        config_paths = {
            "cross_efficient_vit": self.weights_path(
                "model_code/cross-efficient-vit/"
                "configs/"
                "architecture.yaml"
            ),

            "efficient_vit": self.weights_path(
                "model_code/efficient-vit/"
                "configs/"
                "architecture.yaml"
            ),
        }

        if self.variant not in model_paths:
            raise ValueError(
                f"Unknown model variant: {self.variant}. "
                f"Available: {list(model_paths.keys())}"
            )

        model_path = model_paths[self.variant]
        config_path = config_paths[self.variant]

        print(
            f"[DeepSafe] Loading video model: "
            f"{self.variant}"
        )

        print(
            f"[DeepSafe] Device: "
            f"{self.device}"
        )

        # ----------------------------------------------------
        # LOAD CONFIG
        # ----------------------------------------------------

        with open(config_path, "r") as f:
            self.config = yaml.safe_load(f)

        image_size = self.config["model"]["image-size"]

        print(
            f"[DeepSafe] Model image size: "
            f"{image_size}"
        )

        # ----------------------------------------------------
        # CREATE MODEL
        # ----------------------------------------------------

        if self.variant == "cross_efficient_vit":

            net = CrossEfficientViT(
                config=self.config
            )

        else:

            channels = 1280

            if (
                self.config["model"].get(
                    "selected_efficient_net",
                    0
                )
                == 7
            ):
                channels = 2560

            net = EfficientViT(
                config=self.config,
                channels=channels,
                selected_efficient_net=
                    self.config["model"].get(
                        "selected_efficient_net",
                        0
                    ),
            )

        # ----------------------------------------------------
        # LOAD CHECKPOINT
        # ----------------------------------------------------

        print(
            f"[DeepSafe] Loading weights: "
            f"{model_path}"
        )

        checkpoint = torch.load(
            model_path,
            map_location=self.device,
            weights_only=False
        )

        state_dict = checkpoint.get(
            "state_dict",
            checkpoint.get(
                "model",
                checkpoint
            )
        )

        new_state_dict = OrderedDict()

        for key, value in state_dict.items():

            name = (
                key[7:]
                if key.startswith("module.")
                else key
            )

            new_state_dict[name] = value

        net.load_state_dict(
            new_state_dict,
            strict=True
        )

        net.to(self.device)
        net.eval()

        self.model = net

        # ----------------------------------------------------
        # FACE DETECTOR
        # ----------------------------------------------------

        print(
            "[DeepSafe] Loading MTCNN face detector..."
        )

        self.face_detector = MTCNN(
            keep_all=True,
            device=self.device,
            thresholds=FACE_THRESHOLDS,
            min_face_size=MTCNN_MIN_FACE_SIZE,
            select_largest=False,
        )

        # ----------------------------------------------------
        # IMAGE TRANSFORM
        #
        # IMPORTANT:
        # This intentionally matches the original
        # Cross-Efficient ViT validation preprocessing.
        #
        # NO:
        #   /255
        #
        # NO:
        #   ImageNet normalization
        #
        # The original implementation feeds the transformed
        # OpenCV image directly as a float tensor.
        # ----------------------------------------------------

        self.face_transform = Compose(
            [
                IsotropicResize(
                    max_side=image_size,
                    interpolation_down=cv2.INTER_AREA,
                    interpolation_up=cv2.INTER_CUBIC,
                ),

                PadIfNeeded(
                    min_height=image_size,
                    min_width=image_size,
                    border_mode=cv2.BORDER_CONSTANT,
                ),
            ]
        )

        print(
            "[DeepSafe] Video model loaded successfully."
        )

    # ========================================================
    # FACE CROP
    # ========================================================

    def _get_face_crops(self, frame):

        if self.face_detector is None:
            return []

        # ----------------------------------------------------
        # MTCNN expects RGB.
        #
        # The actual model, however, was trained using
        # OpenCV/BGR frames.
        #
        # Therefore:
        #
        # RGB -> MTCNN detection
        # BGR -> model input
        # ----------------------------------------------------

        rgb_frame = cv2.cvtColor(
            frame,
            cv2.COLOR_BGR2RGB
        )

        boxes, probs, landmarks = (
            self.face_detector.detect(
                rgb_frame,
                landmarks=True
            )
        )

        if boxes is None:
            return []

        crops = []

        for box, prob, landmark in zip(
            boxes,
            probs,
            landmarks
        ):

            if prob is None:
                continue

            if prob < FACE_THRESHOLDS[2]:
                continue

            xmin, ymin, xmax, ymax = [
                int(v) for v in box
            ]

            # ------------------------------------------------
            # Safety bounds
            # ------------------------------------------------

            xmin = max(
                0,
                min(xmin, frame.shape[1] - 1)
            )

            xmax = max(
                0,
                min(xmax, frame.shape[1])
            )

            ymin = max(
                0,
                min(ymin, frame.shape[0] - 1)
            )

            ymax = max(
                0,
                min(ymax, frame.shape[0])
            )

            if xmax <= xmin or ymax <= ymin:
                continue

            # ------------------------------------------------
            # Add context around face.
            # This keeps some head/background information.
            # ------------------------------------------------

            face_width = xmax - xmin
            face_height = ymax - ymin

            pad_w = face_width // 3
            pad_h = face_height // 3

            crop_xmin = max(
                0,
                xmin - pad_w
            )

            crop_ymin = max(
                0,
                ymin - pad_h
            )

            crop_xmax = min(
                frame.shape[1],
                xmax + pad_w
            )

            crop_ymax = min(
                frame.shape[0],
                ymax + pad_h
            )

            # IMPORTANT:
            # Keep this crop BGR.
            face_crop = frame[
                crop_ymin:crop_ymax,
                crop_xmin:crop_xmax
            ]

            if face_crop.size == 0:
                continue

            crops.append(face_crop)

        return crops

    # ========================================================
    # MODEL PREDICTION FOR ONE FACE
    # ========================================================

    def _predict_face(self, face_crop):

        transformed = self.face_transform(
            image=face_crop
        )["image"]

        # ----------------------------------------------------
        # CRITICAL FIX
        #
        # Do NOT:
        #
        #   transformed / 255
        #
        # Do NOT apply ImageNet normalization.
        #
        # The original Cross-Efficient ViT training pipeline
        # passes the transformed OpenCV image directly as a
        # float tensor.
        # ----------------------------------------------------

        tensor = torch.from_numpy(
            transformed.astype(np.float32)
        )

        # HWC -> CHW
        tensor = tensor.permute(
            2,
            0,
            1
        )

        # Add batch dimension
        tensor = tensor.unsqueeze(0)

        tensor = tensor.to(
            self.device,
            non_blocking=True
        )

        with torch.no_grad():

            logits = self.model(
                tensor
            )

            # Model was trained with BCEWithLogitsLoss.
            probability = torch.sigmoid(
                logits
            ).reshape(-1)[0].item()

        return float(probability)

    # ========================================================
    # VIDEO PREDICTION
    # ========================================================

    def predict(
        self,
        input_data: str,
        threshold: float
    ) -> PredictionResult:

        print(
            "[DeepSafe] Starting video analysis..."
        )

        # ----------------------------------------------------
        # Extract frames
        # ----------------------------------------------------

        frames = self.extract_frames(
            input_data,
            num_frames=self.frames_per_video
        )

        if not frames:

            print(
                "[DeepSafe] No frames extracted."
            )

            return self.make_result(
                probability=0.5,
                threshold=threshold
            )

        print(
            f"[DeepSafe] Extracted "
            f"{len(frames)} frames."
        )

        all_scores = []

        frames_with_faces = 0

        total_faces = 0

        # ----------------------------------------------------
        # Analyze each frame
        # ----------------------------------------------------

        for frame_index, frame in enumerate(
            frames
        ):

            if frame is None:
                continue

            if frame.size == 0:
                continue

            try:

                face_crops = (
                    self._get_face_crops(
                        frame
                    )
                )

                if not face_crops:
                    continue

                frames_with_faces += 1

                total_faces += len(
                    face_crops
                )

                for face_crop in face_crops:

                    try:

                        score = (
                            self._predict_face(
                                face_crop
                            )
                        )

                        # Ignore NaN/Inf
                        if not np.isfinite(
                            score
                        ):
                            continue

                        # Keep score within valid
                        # probability range.
                        score = float(
                            np.clip(
                                score,
                                0.0,
                                1.0
                            )
                        )

                        all_scores.append(
                            score
                        )

                    except Exception as e:

                        print(
                            "[DeepSafe] "
                            f"Face prediction error: "
                            f"{e}"
                        )

            except Exception as e:

                print(
                    "[DeepSafe] "
                    f"Frame {frame_index} "
                    f"processing error: {e}"
                )

        # ----------------------------------------------------
        # No usable faces
        # ----------------------------------------------------

        if not all_scores:

            print(
                "[DeepSafe] "
                "No usable faces detected."
            )

            return self.make_result(
                probability=0.5,
                threshold=threshold
            )

        # ----------------------------------------------------
        # Aggregate scores
        # ----------------------------------------------------

        mean_score = float(
            np.mean(all_scores)
        )

        median_score = float(
            np.median(all_scores)
        )

        # ----------------------------------------------------
        # Robust aggregation
        #
        # Mean remains the primary score to stay close to
        # the original DeepSafe implementation.
        #
        # Median is logged for debugging.
        # ----------------------------------------------------

        probability = mean_score

        print(
            "[DeepSafe] "
            f"Frames with faces: "
            f"{frames_with_faces}/"
            f"{len(frames)}"
        )

        print(
            "[DeepSafe] "
            f"Faces analyzed: "
            f"{total_faces}"
        )

        print(
            "[DeepSafe] "
            f"Face predictions: "
            f"{len(all_scores)}"
        )

        print(
            "[DeepSafe] "
            f"Mean fake probability: "
            f"{mean_score:.4f}"
        )

        print(
            "[DeepSafe] "
            f"Median fake probability: "
            f"{median_score:.4f}"
        )

        print(
            "[DeepSafe] "
            f"Threshold: "
            f"{threshold:.4f}"
        )

        verdict = (
            "FAKE"
            if probability >= threshold
            else "REAL"
        )

        print(
            "[DeepSafe] "
            f"Final verdict: "
            f"{verdict}"
        )

        return self.make_result(
            probability=probability,
            threshold=threshold
        )

    # ========================================================
    # UNLOAD
    # ========================================================

    def unload(self):

        print(
            "[DeepSafe] Unloading video model..."
        )

        super().unload()

        self.model = None
        self.face_detector = None
        self.face_transform = None
        self.config = None

        gc.collect()

        if torch.cuda.is_available():

            try:
                torch.cuda.empty_cache()
            except Exception:
                pass

        print(
            "[DeepSafe] Video model unloaded."
        )