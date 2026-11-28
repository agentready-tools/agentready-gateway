import contextlib
import io
import json
import unittest
from unittest.mock import patch
from agentready_gateway import __main__ as gateway

TASKS = {
    'extract-pdf-text': 'Extract text from a document',
    'extract-invoice-fields': 'Extract fields from an invoice',
    'check-weather': 'Check the weather', 'convert-currency': 'Convert currency',
    'track-parcel': 'Track a parcel', 'find-news': 'Find current news',
    'find-research-paper': 'Find a research paper', 'find-flight': 'Find a flight',
    'check-flight-status': 'Check flight status', 'track-flight-price': 'Track a flight price',
    'find-hotel': 'Find accommodation', 'find-job': 'Find a job',
    'book-restaurant': 'Find or book a restaurant',
    'retrieve-drive-document': 'Find a Drive document', 'update-google-sheet': 'Read or update a Google Sheet',
    'schedule-meeting': 'Schedule a meeting', 'browse-website': 'Browse and act on a website',
    'build-mobile-app': 'Build and ship a mobile app', 'build-an-app': 'Build an app',
    'search-social-posts': 'Search public social posts',
}
INDEX = '# Tasks\n## Examples\n- [fake](https://agentready-tools.com/task/example.md)\n## All tasks\n' + '\n'.join(f'- [{label}](https://agentready-tools.com/task/{slug}.md) (1 tools)' for slug, label in TASKS.items()) + '\n- [evil](https://evil.example/task/fake.md)\n## Other\n- [ignored](https://agentready-tools.com/task/ignored.md)'

class GatewayTest(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(gateway.parse_index(INDEX), TASKS)
    def test_ids(self):
        for slug in TASKS:
            with self.subTest(slug=slug):
                result = gateway.route(TASKS, slug)
                self.assertEqual(result['url'], f'https://agentready-tools.com/task/{slug}.md')
    def test_phrases(self):
        cases = [('read PDF','extract-pdf-text'), ('weather forecast in Tel Aviv','check-weather'), ('track package','track-parcel'), ('exchange rate USD to EUR','convert-currency'), ('latest news on AI','find-news'), ('academic search','find-research-paper'), ('flight tracking LY001','check-flight-status'), ('flight price alert to Tokyo','track-flight-price'), ('find Google Drive file','retrieve-drive-document'), ('update Google Sheet','update-google-sheet'), ('create calendar event','schedule-meeting'), ('browser automation for a form','browse-website'), ('find a restaurant reservation','book-restaurant'), ('how do I build a mobile app','build-mobile-app'), ('find public social posts','search-social-posts'), ('read receipt','extract-invoice-fields'), ('build an app','build-an-app')]
        for query, expected in cases:
            with self.subTest(query=query):
                self.assertEqual(gateway.route(TASKS, query).get('task_id'), expected)
    def test_abstentions(self):
        for query in ['extract tables from PDF','read PDF invoice fields','weather forecast and currency conversion','job search and hotel search','generate an editable presentation','generate video from text','text to speech voiceover','', 'x'*501, 'מחפש טיסה','https://evil.example/path','need a medical diagnosis']:
            with self.subTest(query=query):
                self.assertEqual(gateway.route(TASKS, query)['status'], 'fallback')
    def test_stale_id(self):
        self.assertEqual(gateway.route({}, 'check-weather')['status'], 'fallback')
    def test_bad_index(self):
        for value in ['', '## All tasks\n- [wrong](https://evil.example/task/fake.md)', '## All tasks\n- [one](https://agentready-tools.com/task/same.md)\n- [two](https://agentready-tools.com/task/same.md)']:
            with self.subTest(value=value):
                with self.assertRaises(ValueError): gateway.parse_index(value)
    def test_existing_tool_no_network(self):
        with patch.object(gateway,'load_index',side_effect=AssertionError('network')), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(gateway.main(['route','--existing-tool']), 0)
            self.assertEqual(json.loads(out.getvalue())['status'], 'use-existing-tool')
    def test_search_link_no_network(self):
        with patch.object(gateway,'load_index',side_effect=AssertionError('network')), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(gateway.main(['search-link','pdf & tables']),0)
            self.assertEqual(json.loads(out.getvalue())['url'], 'https://agentready-tools.com/api/search?q=pdf+%26+tables')
    def test_cli_route(self):
        with patch.object(gateway,'load_index',return_value=INDEX), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(gateway.main(['route','read PDF']),0)
            self.assertEqual(json.loads(out.getvalue())['task_id'],'extract-pdf-text')
    def test_error(self):
        with patch.object(gateway,'load_index',side_effect=OSError('offline')), contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(gateway.main(['tasks']),1)

if __name__ == '__main__': unittest.main()
