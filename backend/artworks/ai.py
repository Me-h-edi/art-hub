"""Automated tests for Art-Hub AI helpers (no Django server needed)."""
import io, sys, unittest
import numpy as np
from PIL import Image
sys.path.insert(0, 'code/art-hub/backend')
from artworks import ai
from fraud_alert import core

THRESHOLD = 0.85

def make_img(kind, seed=0):
    rng = np.random.default_rng(seed)
    if kind == 'noise':
        arr = rng.integers(0, 255, (64, 64, 3), dtype=np.uint8)
    elif kind == 'gradient':
        g = np.linspace(0, 255, 64, dtype=np.uint8)
        arr = np.stack([np.tile(g, (64, 1))] * 3, axis=2)
    else:
        arr = np.zeros((64, 64, 3), dtype=np.uint8); arr[:, :, 2] = 200
    buf = io.BytesIO(); Image.fromarray(arr).save(buf, 'PNG'); buf.seek(0); return buf

class TestCosine(unittest.TestCase):
    def test_identical(self): self.assertAlmostEqual(ai.cosine([1, 2, 3], [1, 2, 3]), 1.0, places=5)
    def test_orthogonal(self): self.assertAlmostEqual(ai.cosine([1, 0], [0, 1]), 0.0, places=5)
    def test_shape_mismatch(self): self.assertEqual(ai.cosine([1, 2], [1, 2, 3]), 0.0)
    def test_zero_vector(self): self.assertEqual(ai.cosine([0, 0], [1, 1]), 0.0)

class TestEmbeddings(unittest.TestCase):
    def test_image_vector_shape_and_norm(self):
        v = ai.embed_image(make_img('gradient'))
        self.assertEqual(len(v), 512); self.assertAlmostEqual(float(np.linalg.norm(v)), 1.0, places=3)
    def test_text_vector_shape_and_norm(self):
        v = ai.embed_text('a calm blue landscape')
        self.assertEqual(len(v), 512); self.assertAlmostEqual(float(np.linalg.norm(v)), 1.0, places=3)
    def test_exact_copy_is_flagged(self):
        a = ai.embed_image(make_img('gradient')); b = ai.embed_image(make_img('gradient'))
        self.assertGreaterEqual(ai.cosine(a, b), THRESHOLD)
    def test_different_images_not_flagged(self):
        a = ai.embed_image(make_img('noise', 1)); b = ai.embed_image(make_img('plain'))
        self.assertLess(ai.cosine(a, b), THRESHOLD)

class TestClassifiers(unittest.TestCase):
    def test_detector_output_format(self):
        r = ai.detect_ai_art(make_img('noise'))
        self.assertIn(r['label'], ('AI-Generated', 'Human / Original Art'))
        self.assertTrue(0 <= r['ai_confidence'] <= 100)
    def test_category_is_known_label(self):
        r = ai.classify_artwork(make_img('plain'))
        self.assertIn(r['category'], ai._get_labels())

class TestFraud(unittest.TestCase):
    @classmethod
    def setUpClass(cls): core.train()
    normal = dict(account_age_days=200, orders_per_day=0, avg_price_bdt=1800, failed_payments=0, same_address_orders=0)
    bad = dict(account_age_days=1, orders_per_day=9, avg_price_bdt=15000, failed_payments=6, same_address_orders=5)
    def test_normal_not_flagged(self):
        r = core.risk_score(self.normal); self.assertFalse(r['flagged']); self.assertLess(r['risk_score'], 50)
    def test_suspicious_flagged_with_reasons(self):
        r = core.risk_score(self.bad); self.assertTrue(r['flagged']); self.assertGreaterEqual(len(r['reasons']), 3)
    def test_score_range(self):
        for x in (self.normal, self.bad): self.assertTrue(0 <= core.risk_score(x)['risk_score'] <= 100)

if __name__ == '__main__':
    unittest.main(verbosity=2)