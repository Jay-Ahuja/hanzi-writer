"""Tests for the choosing in computer-voice.py (not run in CI, which has no Python packages):

.data-cache/voice/venv/bin/python scripts/computer-voice.test.py
"""

import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("voice", Path(__file__).with_name("computer-voice.py"))
voice = importlib.util.module_from_spec(spec)
spec.loader.exec_module(voice)


def word(hanzi, *sounds, erhua=False, light=False):
    said = {"syllables": [s[:-1] for s in sounds], "tones": [int(s[-1]) for s in sounds]}
    return {"key": hanzi, "hanzi": hanzi, "erhua": erhua, "light": light, **said}


def take(*heard, seconds=1.0, **more):
    return {"heard": list(heard), "seconds": seconds, **more}


class FakeTones:
    """Takes carry their own tone score; None fails."""

    def score(self, word, take):
        return take["tone"]


class Sounds(unittest.TestCase):
    def test_both_recognisers_must_hear_the_syllables(self):
        discount = word("打折", "da3", "zhe2")
        self.assertTrue(voice.sounds_right(discount, take("打折", "打折")))
        self.assertTrue(voice.sounds_right(discount, take("打折", "大哲")))  # tones are checked by pitch
        self.assertFalse(voice.sounds_right(discount, take("打折", "打车")))
        self.assertFalse(voice.sounds_right(discount, take("打折", "")))
        self.assertFalse(voice.sounds_right(discount, take("打折啊", "打折")))

    def test_a_listener_may_leave_out_erhua(self):
        thief = word("小偷儿", "xiao3", "tou1", erhua=True)
        self.assertTrue(voice.sounds_right(thief, take("小偷儿", "小偷")))

    def test_a_word_usually_read_another_way_is_doubtful(self):
        self.assertTrue(voice.doubtful(word("所长", "suo3", "chang2")))
        self.assertFalse(voice.doubtful(word("老师", "lao3", "shi1")))
        self.assertFalse(voice.doubtful(word("女婿", "nv3", "xu5")))


class Choosing(unittest.TestCase):
    teacher = word("老师", "lao3", "shi1")

    def choose(self, *takes):
        best = voice.choose(self.teacher, list(takes), FakeTones())
        return best and best[1]["n"]

    def test_the_surest_tones_win_among_takes_heard_alike(self):
        self.assertEqual(self.choose(take("老师", "老师", n=0, tone=-2), take("老师", "老师", n=1, tone=-1)), 1)

    def test_being_heard_as_the_very_word_comes_first(self):
        self.assertEqual(self.choose(take("老师", "老师", n=0, tone=-2), take("老师", "老诗", n=1, tone=-1)), 0)

    def test_wrong_sounds_wrong_tones_and_long_takes_never_pass(self):
        self.assertIsNone(
            self.choose(
                take("老是吗", "老师", n=0, tone=0),
                take("老师", "老师", n=1, tone=None),
                take("老师", "老师", n=2, tone=0, seconds=4.5),
            )
        )


class Shapes(unittest.TestCase):
    def test_a_syllable_too_many_or_no_voice_has_no_shape(self):
        steady = {"pitch": [0] * 10 + [200] * 60, "starts": [0.1, 0.4]}
        self.assertEqual(len(voice.shapes(steady, 2, 12, 3)), 2)
        self.assertIsNone(voice.shapes(steady, 3, 12, 3))
        self.assertIsNone(voice.shapes({"pitch": [0] * 70, "starts": [0.1, 0.4]}, 2, 12, 3))


if __name__ == "__main__":
    unittest.main()
