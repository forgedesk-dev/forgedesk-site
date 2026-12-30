import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

import env_guard


class EnvGuardTests(unittest.TestCase):
    def test_clean_env_file_passes(self) -> None:
        text = (
            "\ufeff# Service config\n"
            "export APP_ENV=production\n"
            'APP_NAME="ForgeDesk Service"\n'
            "PORT=8080 # inline note\n"
        )
        res = env_guard.lint_env_text(text)
        self.assertTrue(res["valid"])
        self.assertEqual(res["key_count"], 3)
        self.assertEqual(res["error_count"], 0)
        self.assertEqual(res["warning_count"], 0)

    def test_detects_duplicates_spaces_empty_placeholders_and_prefixes(self) -> None:
        text = "\n".join(
            [
                "DB_HOST=localhost",
                "DB_HOST=backup",
                "NO_EQUALS_HERE",
                "9BAD=value",
                "APP_TITLE=My App",
                "EMPTY_VAL=",
                "API_SECRET=changeme",
                "TOKEN=<your-token-here>",
                "OPENAI_KEY=sk-demo0000",
                "GH_TOKEN=ghp_demo0000",
            ]
        )
        res = env_guard.lint_env_text(text)
        codes = [item["code"] for item in res["issues"]]

        self.assertFalse(res["valid"])
        self.assertIn("duplicate_key", codes)
        self.assertIn("missing_equals", codes)
        self.assertIn("invalid_key", codes)
        self.assertIn("unquoted_space", codes)
        self.assertIn("empty_value", codes)
        self.assertEqual(codes.count("placeholder_secret"), 2)
        self.assertEqual(codes.count("secret_prefix"), 2)

    def test_compares_keys_against_env_example(self) -> None:
        example = "APP_ENV=development\nDATABASE_URL=\nREDIS_URL=\n"
        actual = "APP_ENV=production\nDATABASE_URL=postgres://localhost/db\nEXTRA_FLAG=1\n"
        res = env_guard.lint_env_text(actual, example_text=example, file_label=".env")
        codes = {item["key"]: item["code"] for item in res["issues"]}

        self.assertFalse(res["valid"])
        self.assertEqual(codes.get("REDIS_URL"), "missing_key")
        self.assertEqual(codes.get("EXTRA_FLAG"), "extra_key")

    def test_cli_exit_codes_and_json_output(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            env_file = tmp_path / ".env"
            example_file = tmp_path / ".env.example"

            # Warnings only: exit 0 normally, exit 1 with --strict
            env_file.write_text("APP_NAME=My App\n", encoding="utf-8")
            buf = io.StringIO()
            with redirect_stdout(buf):
                rc_normal = env_guard.main([str(env_file), "--format", "json"])
            self.assertEqual(rc_normal, 0)
            payload = json.loads(buf.getvalue())
            self.assertEqual(payload["warning_count"], 1)
            self.assertTrue(payload["ok"])

            buf_strict = io.StringIO()
            with redirect_stdout(buf_strict):
                rc_strict = env_guard.main([str(env_file), "--strict", "--format", "json"])
            self.assertEqual(rc_strict, 1)
            strict_payload = json.loads(buf_strict.getvalue())
            self.assertFalse(strict_payload["ok"])

            # Missing example key: exit 1
            example_file.write_text("APP_NAME=\nREQUIRED_KEY=\n", encoding="utf-8")
            buf_err = io.StringIO()
            with redirect_stdout(buf_err):
                rc_err = env_guard.main([str(env_file), "--example", str(example_file)])
            self.assertEqual(rc_err, 1)
            self.assertIn("missing_key", buf_err.getvalue())

            # Missing file: exit 2
            rc_missing = env_guard.main([str(tmp_path / "does-not-exist.env")])
            self.assertEqual(rc_missing, 2)


if __name__ == "__main__":
    unittest.main(verbosity=2)
